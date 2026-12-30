import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { OverdueNoticeDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import {
  createOverdueNotice,
  createOverdueNoticeDocument,
  updateOverdueNotice,
} from "@/mutations/overdueNotices";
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
    res.json(await createOverdueNoticeDocument(parseInt(id)));
  },
);
