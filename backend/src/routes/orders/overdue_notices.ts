import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { OverdueNoticeDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { validateRequest } from "@/helpers/validateRequest";
import { createOverdueNotice, updateOverdueNotice } from "@/mutations/overdueNotices";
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

overdueNoticesRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: overdueNoticeCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    res.json(await createOverdueNotice(req.body as OverdueNoticeCreatePayload));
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
    res.json(await updateOverdueNotice(parseInt(id), req.body as OverdueNoticeUpdatePayload));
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
