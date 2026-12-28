import fs from "node:fs/promises";

import express from "express";
import formidable from "formidable";
import { EntityTarget, In } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { APP_MAIL_INVOICE_FROM } from "@/config";
import { getAppDataSource } from "@/db";
import { getDocumentPdfFilename, isZugferdCreditNote } from "@/global/documentFilename";
import { DocumentKind } from "@/global/types/appTypes";
import {
  AnyDocument,
  ErrorCode,
  PaginationResponse,
  UserPermissions,
} from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { documentKinds, documentTables, findDocuments } from "@/helpers/documents";
import { logError } from "@/helpers/logging";
import { sanitizeFilename } from "@/helpers/utils";
import { parsePayload, validateRequest } from "@/helpers/validateRequest";
import { renderSinglePDF } from "@/pdf/documentPDF";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import { createDocumentRouter } from "@/routes/documents/documentRouter";
import { invoiceDocumentsRouter } from "@/routes/documents/invoice_documents";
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

    const results = await Promise.all(
      Object.values(documentTables).map(({ entity }) => {
        const query = getAppDataSource()
          .manager.createQueryBuilder(entity as EntityTarget<AnyDocument["document"]>, "document")
          .orderBy("created_at", "DESC")
          .take(take);
        if (search) {
          query.where("(id LIKE '%' || :search || '%' OR order_title LIKE '%' || :search || '%')", {
            search: search.trim(),
          });
        }
        return query.getManyAndCount();
      }),
    );

    res.json({
      data: results
        .flatMap(([documents]) => documents)
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, take),
      totalCount: results.reduce((sum, [, count]) => sum + count, 0),
    } as PaginationResponse<AnyDocument["document"]>);
  },
);

// only reads data: listed in READ_ONLY_ALLOWED_ENDPOINTS for the read-only user
documentsRouter.post(
  "/pdf-download",
  [
    checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW),
    validateRequest({ body: pdfDownloadPayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const payload = req.body as PdfDownloadPayload;

    if (payload.length === 0) {
      throw new ApiError(ErrorCode.PDF_NO_DOCUMENTS_SELECTED);
    } else if (payload.length > 50) {
      throw new ApiError(ErrorCode.PDF_TOO_MANY_DOCUMENTS_SELECTED);
    }

    const dataSource = getAppDataSource();
    const results = await Promise.all(
      documentKinds.map((kind) => {
        const ids = payload.filter((item) => item.kind === kind).map((item) => item.id);
        return ids.length > 0 ? findDocuments(dataSource, kind, { id: In(ids) }) : [];
      }),
    );
    const allDocuments = results.flat();

    if (allDocuments.length !== payload.length) {
      throw new ApiError(ErrorCode.PDF_NOT_ALL_DOCUMENTS_FOUND);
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
      logError(`Could not generate a PDF for: ${payload.map((item) => item.id)}`, error);
      throw error;
    }
  },
);

documentsRouter.post(
  "/send-email",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_SEND_EMAIL)],
  async (req: express.Request, res: express.Response) => {
    const form = formidable({});
    const [fields, files] = await form.parse(req);
    const rawPayload = fields.payload?.[0];
    const additionalAttachments = files["additional-attachments"] || [];

    try {
      await sendDocumentEmail(rawPayload, additionalAttachments);
    } finally {
      // formidable stores the uploaded files in the temporary folder, where they would stay
      await Promise.all(additionalAttachments.map((file) => fs.rm(file.filepath, { force: true })));
    }

    res.sendStatus(201);
  },
);

async function sendDocumentEmail(rawPayload: unknown, additionalAttachments: formidable.File[]) {
  const parsed = parsePayload(sendEmailPayload, rawPayload, "body.payload");
  if (parsed.error) throw parsed.error;
  const payload: SendEmailPayload = parsed.data;

  const dataSource = getAppDataSource();

  const [document] = await findDocuments(dataSource, payload.kind, { id: payload.id });
  if (!document) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);

  let pdfAsString: string;

  try {
    pdfAsString = (await renderSinglePDF(document)).toString("base64");
  } catch (error) {
    logError(`Could not generate a PDF for ${payload.kind} - ${payload.id}`, error);
    throw error;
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
}

documentsRouter.use("/offers", createDocumentRouter(DocumentKind.offer));
documentsRouter.use("/overdue_notices", createDocumentRouter(DocumentKind.overdueNotice));
documentsRouter.use("/invoices", invoiceDocumentsRouter);
documentsRouter.use("/credit_notes", createDocumentRouter(DocumentKind.creditNote));
