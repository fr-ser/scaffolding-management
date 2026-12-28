import express from "express";
import { EntityManager, In } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { InvoiceDocument, OverdueNoticeDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { validateRequest } from "@/helpers/validateRequest";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import {
  OverdueNoticeCreatePayload,
  OverdueNoticeUpdatePayload,
  overdueNoticeCreatePayload,
  overdueNoticeUpdatePayload,
} from "@/schemas/orders";

export const overdueNoticesRouter = createSubOrderRouter({
  entity: OverdueNotice,
  documentEntity: OverdueNoticeDocument,
  documentForeignKey: "overdue_notice_id",
});

/** Referenced invoice documents must exist on the order of the overdue notice. */
async function checkInvoiceDocuments(
  manager: EntityManager,
  orderId: string,
  invoiceDocumentIds: string[],
) {
  // The schema guarantees distinct IDs, so the count has to match.
  const count = await manager.countBy(InvoiceDocument, {
    id: In(invoiceDocumentIds),
    order_id: orderId,
  });
  if (count !== invoiceDocumentIds.length) {
    throw new ApiError(
      ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND,
      400,
      "Referenced invoices must exist on the same order.",
    );
  }
}

overdueNoticesRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: overdueNoticeCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const dataSource = getAppDataSource();
    const payload = req.body as OverdueNoticeCreatePayload;
    const payloadWitDocuments = {
      ...payload,
      invoice_documents: payload.invoice_documents.map((id) => ({ id })),
    };

    const overdueNotice = dataSource.manager.create(OverdueNotice, { ...payloadWitDocuments });

    await dataSource.transaction(async (transactionalEntityManager) => {
      await checkInvoiceDocuments(
        transactionalEntityManager,
        payload.order_id,
        payload.invoice_documents,
      );
      await transactionalEntityManager.insert(OverdueNotice, overdueNotice);
      await transactionalEntityManager
        .createQueryBuilder()
        .relation(OverdueNotice, "invoice_documents")
        .of(overdueNotice)
        .add(payloadWitDocuments.invoice_documents);
    });

    res.json(overdueNotice);
  },
);

overdueNoticesRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: overdueNoticeUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const payload = req.body as OverdueNoticeUpdatePayload;

    const { invoice_documents: invoiceDocuments, ...payloadWithoutDocuments } = payload;

    const overdueNotice = await dataSource.transaction(async (transactionalEntityManager) => {
      const stored = await transactionalEntityManager.findOne(OverdueNotice, {
        where: { id: parseInt(id) },
        relations: { invoice_documents: true },
      });
      if (!stored) return null;

      // Check the combined state: a new order must also hold the stored invoice documents.
      if (invoiceDocuments !== undefined || payload.order_id !== undefined) {
        const invoiceDocumentIds =
          invoiceDocuments ?? stored.invoice_documents.map((document) => document.id);
        await checkInvoiceDocuments(
          transactionalEntityManager,
          payload.order_id ?? stored.order_id,
          invoiceDocumentIds,
        );
      }

      if (Object.keys(payloadWithoutDocuments).length > 0) {
        await transactionalEntityManager.update(OverdueNotice, id, payloadWithoutDocuments);
      }
      if (invoiceDocuments !== undefined) {
        await transactionalEntityManager
          .createQueryBuilder()
          .relation(OverdueNotice, "invoice_documents")
          .of(stored)
          .addAndRemove(
            invoiceDocuments.map((documentId) => ({ id: documentId })),
            stored.invoice_documents,
          );
      }
      return transactionalEntityManager.findOne(OverdueNotice, {
        where: { id: parseInt(id) },
        relations: { invoice_documents: true },
      });
    });

    if (overdueNotice == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(overdueNotice);
  },
);

overdueNoticesRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const overdueNotice = await dataSource.manager.findOne(OverdueNotice, {
      where: { id: parseInt(id) },
      relations: { order: { client: true } },
      loadRelationIds: { relations: ["invoice_documents"] },
    });
    if (!overdueNotice) {
      throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    }

    const document = dataSource.manager.create(OverdueNoticeDocument, {
      ...copyOrderData(overdueNotice.order),
      id: await getNextDocumentId(
        dataSource.manager,
        DocumentKind.overdueNotice,
        overdueNotice.notice_date,
      ),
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
        throw new ApiError(ErrorCode.DUPLICATE_DOCUMENT, 409);
      }
      throw error;
    }
  },
);
