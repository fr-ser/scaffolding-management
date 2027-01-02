import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { findDocuments } from "@/helpers/documents";
import { deleteDocument } from "@/mutations/documents";

export function createDocumentRouter(kind: DocumentKind) {
  const router = express.Router();

  router.get(
    "/:id",
    [checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW)],
    async (req: express.Request, res: express.Response) => {
      const { id } = req.params as Record<string, string>;
      const [result] = await findDocuments(getAppDataSource(), kind, { id });
      if (!result) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      res.json(result.document);
    },
  );

  router.delete(
    "/:id",
    [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
    async (req: express.Request, res: express.Response) => {
      const { id } = req.params as Record<string, string>;
      res.json(await deleteDocument(kind, id));
    },
  );

  return router;
}
