import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { OverdueNoticeDocument } from "@/db/entities/documents";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

export const overdueNoticeDocumentsRouter = express.Router();

overdueNoticeDocumentsRouter.get(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const document = await dataSource.manager.findOne(OverdueNoticeDocument, {
      relations: { invoice_documents: { items: true } },
      where: { id },
    });

    if (!document) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(document);
  },
);

overdueNoticeDocumentsRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const result = await dataSource.manager.delete(OverdueNoticeDocument, { id });
    if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(result);
  },
);
