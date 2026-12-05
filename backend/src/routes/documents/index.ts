import express from "express";
import formidable from "formidable";
import { In, SelectQueryBuilder } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { APP_MAIL_INVOICE_FROM } from "@/config";
import { getAppDataSource } from "@/db";
import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { getDocumentPdfFilename, isZugferdCreditNote } from "@/global/documentFilename";
import { neverFunction } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import {
  AnyDocument,
  ErrorCode,
  PaginationResponse,
  UserPermissions,
} from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { log } from "@/helpers/logging";
import { mergeSortedDocuments, sanitizeFilename } from "@/helpers/utils";
import { parsePayload, validateRequest } from "@/helpers/validateRequest";
import { renderSinglePDF } from "@/pdf/documentPDF";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import { creditNoteDocumentsRouter } from "@/routes/documents/credit_note_documents";
import { invoiceDocumentsRouter } from "@/routes/documents/invoice_documents";
import { offerDocumentsRouter } from "@/routes/documents/offer_documents";
import { overdueNoticeDocumentsRouter } from "@/routes/documents/overdue_notice_documents";
import {
  DocumentListQuery,
  PdfDownloadPayload,
  SendEmailPayload,
  documentListQuery,
  pdfDownloadPayload,
  sendEmailPayload,
} from "@/schemas/documents";
import { AttachmentInterface, sendMail } from "@/services/email";

export const documentsRouter = express.Router();

documentsRouter.get(
  "",
  [
    checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW),
    validateRequest({ query: documentListQuery }),
  ],
  async (
    req: express.Request<object, unknown, unknown, DocumentListQuery>,
    res: express.Response,
  ) => {
    // "regular" pagination will not work with this endpoint that returns data from
    // multiple tables.
    const { take, search } = req.query;

    let baseInvoiceQuery: SelectQueryBuilder<InvoiceDocument>;
    let baseOfferQuery: SelectQueryBuilder<OfferDocument>;
    let baseOverdueNoticeQuery: SelectQueryBuilder<OverdueNoticeDocument>;
    let baseCreditNoteQuery: SelectQueryBuilder<CreditNoteDocument>;

    if (!search) {
      baseInvoiceQuery = getAppDataSource().manager.createQueryBuilder(InvoiceDocument, "invoice");
      baseOfferQuery = getAppDataSource().manager.createQueryBuilder(OfferDocument, "offer");
      baseOverdueNoticeQuery = getAppDataSource().manager.createQueryBuilder(
        OverdueNoticeDocument,
        "overdue_notice",
      );
      baseCreditNoteQuery = getAppDataSource().manager.createQueryBuilder(
        CreditNoteDocument,
        "credit_note",
      );
    } else {
      const cleanSearch = search.trim();
      baseInvoiceQuery = getAppDataSource()
        .manager.createQueryBuilder(InvoiceDocument, "invoice")
        .where("(id LIKE '%' || :search || '%' OR order_title LIKE '%' || :search || '%')", {
          search: cleanSearch,
        });

      baseOfferQuery = getAppDataSource()
        .manager.createQueryBuilder(OfferDocument, "offer")
        .where("(id LIKE '%' || :search || '%' OR order_title LIKE '%' || :search || '%')", {
          search: cleanSearch,
        });
      baseOverdueNoticeQuery = getAppDataSource()
        .manager.createQueryBuilder(OverdueNoticeDocument, "overdue_notice")
        .where("(id LIKE '%' || :search || '%' OR order_title LIKE '%' || :search || '%')", {
          search: cleanSearch,
        });
      baseCreditNoteQuery = getAppDataSource()
        .manager.createQueryBuilder(CreditNoteDocument, "credit_note")
        .where("(id LIKE '%' || :search || '%' OR order_title LIKE '%' || :search || '%')", {
          search: cleanSearch,
        });
    }

    const allDataResult = await Promise.all([
      baseInvoiceQuery.take(take).orderBy("created_at", "DESC").getMany(),
      baseOfferQuery.take(take).orderBy("created_at", "DESC").getMany(),
      baseOverdueNoticeQuery.take(take).orderBy("created_at", "DESC").getMany(),
      baseCreditNoteQuery.take(take).orderBy("created_at", "DESC").getMany(),
      baseInvoiceQuery.getCount(),
      baseOfferQuery.getCount(),
      baseOverdueNoticeQuery.getCount(),
      baseCreditNoteQuery.getCount(),
    ]);

    const data = allDataResult.slice(0, 4) as [
      OfferDocument[],
      InvoiceDocument[],
      OverdueNoticeDocument[],
      CreditNoteDocument[],
    ];

    const counts = allDataResult.slice(4) as number[];

    res.json({
      data: mergeSortedDocuments(...data, {
        isAscending: false,
        maxItems: take,
      }),
      totalCount: counts.reduce((acc, item) => acc + item, 0),
    } as PaginationResponse<
      InvoiceDocument | OfferDocument | OverdueNoticeDocument | CreditNoteDocument
    >);
  },
);

documentsRouter.post(
  "/pdf-download",
  [
    checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW),
    validateRequest({ body: pdfDownloadPayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const payload = req.body as PdfDownloadPayload;

    if (payload.length === 0) {
      next(new ApiError(ErrorCode.PDF_NO_DOCUMENTS_SELECTED));
      return;
    } else if (payload.length > 50) {
      next(new ApiError(ErrorCode.PDF_TOO_MANY_DOCUMENTS_SELECTED));
      return;
    }

    const dataSource = getAppDataSource();
    const allDocuments = (
      (await Promise.all([
        dataSource.manager
          .find(InvoiceDocument, {
            where: {
              id: In(
                payload.filter((item) => item.kind === DocumentKind.invoice).map((item) => item.id),
              ),
            },
            relations: { items: true },
          })
          .then((result) =>
            result.map((item) => {
              return { kind: DocumentKind.invoice, document: item };
            }),
          ),
        dataSource.manager
          .find(OfferDocument, {
            where: {
              id: In(
                payload.filter((item) => item.kind === DocumentKind.offer).map((item) => item.id),
              ),
            },
            relations: { items: true },
          })
          .then((result) =>
            result.map((item) => {
              return { kind: DocumentKind.offer, document: item };
            }),
          ),
        dataSource.manager
          .find(OverdueNoticeDocument, {
            where: {
              id: In(
                payload
                  .filter((item) => item.kind === DocumentKind.overdueNotice)
                  .map((item) => item.id),
              ),
            },
            relations: { invoice_documents: { items: true } },
          })
          .then((result) =>
            result.map((item) => {
              return { kind: DocumentKind.overdueNotice, document: item };
            }),
          ),
        dataSource.manager
          .find(CreditNoteDocument, {
            where: {
              id: In(
                payload
                  .filter((item) => item.kind === DocumentKind.creditNote)
                  .map((item) => item.id),
              ),
            },
            relations: { items: true },
          })
          .then((result) =>
            result.map((item) => {
              return { kind: DocumentKind.creditNote, document: item };
            }),
          ),
      ])) as AnyDocument[][]
    ).flat();

    if (allDocuments.length !== payload.length) {
      next(new ApiError(ErrorCode.PDF_NOT_ALL_DOCUMENTS_FOUND));
      return;
    }

    try {
      const pdf =
        allDocuments.length === 1
          ? await renderSinglePDF(allDocuments[0])
          : await renderMultiplePDF(allDocuments);
      res.contentType("application/pdf");
      let filename = "document.pdf";
      const [singleDocument] = allDocuments;
      if (
        allDocuments.length === 1 &&
        (singleDocument.kind === DocumentKind.invoice ||
          singleDocument.kind === DocumentKind.creditNote)
      ) {
        filename = getDocumentPdfFilename(
          singleDocument.document.id,
          singleDocument.kind,
          isZugferdCreditNote(singleDocument.document),
        );
      }
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(pdf);
    } catch (error) {
      log(`Could not generate a PDF for: ${payload.map((item) => item.id)}`, error);
      next(error);
    }
  },
);

documentsRouter.post(
  "/send-email",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_SEND_EMAIL)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const form = formidable({});
    let rawPayload: unknown;
    let additionalAttachments: formidable.File[];
    try {
      const [fields, files] = await form.parse(req);
      rawPayload = fields.payload?.[0];
      additionalAttachments = files["additional-attachments"] || [];
    } catch (error) {
      log("Error getting data from request", error);
      next(error);
      return;
    }

    const parsed = parsePayload(sendEmailPayload, rawPayload, "body.payload");
    if (parsed.error) {
      next(parsed.error);
      return;
    }
    const payload: SendEmailPayload = parsed.data;

    const dataSource = getAppDataSource();

    let dataForPdfGeneration;

    if (payload.kind === DocumentKind.invoice) {
      const document = await dataSource.manager.findOne(InvoiceDocument, {
        relations: { items: true },
        where: { id: payload.id },
      });
      dataForPdfGeneration = { kind: payload.kind, document };
    } else if (payload.kind === DocumentKind.offer) {
      const document = await dataSource.manager.findOne(OfferDocument, {
        relations: { items: true },
        where: { id: payload.id },
      });
      dataForPdfGeneration = { kind: payload.kind, document };
    } else if (payload.kind === DocumentKind.overdueNotice) {
      const document = await dataSource.manager.findOne(OverdueNoticeDocument, {
        relations: { invoice_documents: { items: true } },
        where: { id: payload.id },
      });
      dataForPdfGeneration = { kind: payload.kind, document };
    } else if (payload.kind === DocumentKind.creditNote) {
      const document = await dataSource.manager.findOne(CreditNoteDocument, {
        relations: { items: true },
        where: { id: payload.id },
      });
      dataForPdfGeneration = { kind: payload.kind, document };
    } else neverFunction(payload.kind);

    if (dataForPdfGeneration.document == null) {
      next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
      return;
    }

    let pdfAsString: string;

    try {
      pdfAsString = (await renderSinglePDF(dataForPdfGeneration as AnyDocument)).toString("base64");
    } catch (error) {
      log(`Could not generate a PDF for ${payload.kind} - ${payload.id}`, error);
      next(error);
      return;
    }

    const emailAttachments: AttachmentInterface[] = [
      {
        filename: sanitizeFilename(payload.attachmentName),
        content: pdfAsString,
        encoding: "base64",
      },
    ];

    for (const attachment of additionalAttachments) {
      emailAttachments.push({
        filename: attachment.originalFilename || "Anhang",
        path: attachment.filepath,
      });
    }

    await sendMail(
      [payload.recipient],
      payload.subject,
      payload.message,
      emailAttachments,
      APP_MAIL_INVOICE_FROM,
    );

    res.sendStatus(201);
  },
);

documentsRouter.use("/offers", offerDocumentsRouter);
documentsRouter.use("/overdue_notices", overdueNoticeDocumentsRouter);
documentsRouter.use("/invoices", invoiceDocumentsRouter);
documentsRouter.use("/credit_notes", creditNoteDocumentsRouter);
