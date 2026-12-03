import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { OverdueNoticeDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { OverdueNoticeCreate, OverdueNoticeUpdate } from "@/global/types/dataEditTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { getBusinessDate } from "@/helpers/dates";
import { findFirstUnusedNumber } from "@/helpers/findFirstUnusedNumber";
import { validateDateFields } from "@/helpers/validateDates";

export const overdueNoticesRouter = express.Router();

overdueNoticesRouter.get(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_VIEW)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const overdue_notice = await dataSource.manager.findOne(OverdueNotice, {
      where: { id: parseInt(id) },
    });

    if (!overdue_notice) next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
    else res.json(overdue_notice);
  },
);

overdueNoticesRouter.post(
  "",
  [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const dataSource = getAppDataSource();
    const payload = req.body as OverdueNoticeCreate;
    validateDateFields(
      payload,
      {
        notice_date: "Notice date",
        payments_until: "Payments until",
        payment_target: "Payment due date",
      },
      true,
    );
    const payloadWitDocuments = {
      ...payload,
      invoice_documents: payload.invoice_documents.map((id) => ({ id })),
    };

    const overdueNotice = dataSource.manager.create(OverdueNotice, { ...payloadWitDocuments });

    try {
      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.insert(OverdueNotice, overdueNotice);
        await transactionalEntityManager
          .createQueryBuilder()
          .relation(OverdueNotice, "invoice_documents")
          .of(overdueNotice)
          .add(payloadWitDocuments.invoice_documents);
      });

      res.json(overdueNotice);
    } catch (error) {
      next(error);
      return;
    }
  },
);

overdueNoticesRouter.patch(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const payload = req.body as OverdueNoticeUpdate;
    let overdueNotice: OverdueNotice | null;

    validateDateFields(
      payload,
      {
        notice_date: "Notice date",
        payments_until: "Payments until",
        payment_target: "Payment due date",
      },
      false,
    );
    let invoiceDocumentUpdates = undefined;
    if (payload.invoice_documents) {
      invoiceDocumentUpdates = payload.invoice_documents.map((docId) => ({ id: docId }));
    }
    const payloadWithoutID = { ...payload, invoice_documents: undefined };

    try {
      await dataSource.manager.update(OverdueNotice, id, payloadWithoutID);
      overdueNotice = await dataSource.manager.findOne(OverdueNotice, {
        where: { id: parseInt(id) },
        relations: { invoice_documents: true },
      });

      if (overdueNotice && invoiceDocumentUpdates != undefined) {
        await dataSource.manager
          .createQueryBuilder()
          .relation(OverdueNotice, "invoice_documents")
          .of(overdueNotice)
          .addAndRemove(invoiceDocumentUpdates, overdueNotice.invoice_documents);
      }
    } catch (error) {
      next(error);
      return;
    }

    if (overdueNotice != null) res.json(overdueNotice);
    else next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
  },
);

overdueNoticesRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();

    const documentCount = await dataSource.manager.countBy(OverdueNoticeDocument, {
      overdue_notice_id: parseInt(id),
    });
    if (documentCount > 0) {
      next(new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT));
      return;
    }

    try {
      res.json(await dataSource.manager.delete(OverdueNotice, { id }));
    } catch (error) {
      next(error);
    }
  },
);

overdueNoticesRouter.get(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    res.json(
      await dataSource.manager.find(OverdueNoticeDocument, {
        where: { overdue_notice_id: parseInt(id) },
      }),
    );
  },
);

overdueNoticesRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const overdueNotice = await dataSource.manager.findOne(OverdueNotice, {
      where: { id: parseInt(id) },
      relations: { order: { client: true } },
      loadRelationIds: { relations: ["invoice_documents"] },
    });
    if (!overdueNotice) {
      next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
      return;
    }

    const documentsOfTheMonth = await dataSource.manager.query(`
      SELECT id from overdue_notice_document where id LIKE 'M${overdueNotice.notice_date.substring(0, 7)}-%'
    `);
    const firstUnusedNumber = findFirstUnusedNumber(
      documentsOfTheMonth.map((doc: { id: string }) => doc.id),
    );

    const document = dataSource.manager.create(OverdueNoticeDocument, {
      id: `M${overdueNotice.notice_date.substring(0, 7)}-${String(firstUnusedNumber).padStart(2, "0")}`,
      order_id: overdueNotice.order_id,
      creation_date: getBusinessDate(),
      client_id: overdueNotice.order.client_id,
      client_email: overdueNotice.order.client.email,
      client_company_name: overdueNotice.order.client.company_name,
      client_first_name: overdueNotice.order.client.first_name,
      client_last_name: overdueNotice.order.client.last_name,
      client_street_and_number: overdueNotice.order.client.street_and_number,
      client_postal_code: overdueNotice.order.client.postal_code,
      client_city: overdueNotice.order.client.city,
      client_country: overdueNotice.order.client.country || "DE",
      client_vat_id: overdueNotice.order.client.vat_id,
      client_reverse_vat: overdueNotice.order.client.reverse_vat ?? false,
      order_title: overdueNotice.order.title,
      overdue_notice_id: overdueNotice.id,
      notice_level: overdueNotice.notice_level,
      notice_date: overdueNotice.notice_date,
      payments_until: overdueNotice.payments_until,
      payment_target: overdueNotice.payment_target,
      notice_costs: overdueNotice.notice_costs,
      default_interest: overdueNotice.default_interest,
    });

    try {
      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.insert(OverdueNoticeDocument, document);
        await transactionalEntityManager
          .createQueryBuilder()
          .relation(OverdueNoticeDocument, "invoice_documents")
          .of(document)
          .add(overdueNotice.invoice_documents);
      });

      res.json(document);
    } catch (error) {
      if (isSQLiteConstraintErrorOnColumn(error, "overdue_notice_document.overdue_notice_id")) {
        next(new ApiError(ErrorCode.DUPLICATE_DOCUMENT, 409));
        return;
      }

      next(error);
      return;
    }
  },
);
