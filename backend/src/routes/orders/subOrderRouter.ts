import express from "express";
import { EntityTarget, FindOptionsWhere, ObjectLiteral } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { validateParam } from "@/helpers/validateRequest";
import { numericId } from "@/schemas/common";

/**
 * Creates a router with the routes that are the same for all sub-orders
 * (offers, invoices, credit notes and overdue notices).
 */
export function createSubOrderRouter(options: {
  entity: EntityTarget<ObjectLiteral>;
  documentEntity: EntityTarget<ObjectLiteral>;
  /** The column of the document entity with the ID of the sub-order */
  documentForeignKey: string;
}) {
  const { entity, documentEntity, documentForeignKey } = options;
  const router = express.Router();
  router.param("id", validateParam(numericId));

  const getId = (req: express.Request) => parseInt((req.params as Record<string, string>).id);
  const whereDocument = (id: number): FindOptionsWhere<ObjectLiteral> => ({
    [documentForeignKey]: id,
  });

  router.get(
    "/:id",
    [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_VIEW)],
    async (req: express.Request, res: express.Response) => {
      const subOrder = await getAppDataSource().manager.findOneBy(entity, { id: getId(req) });
      if (!subOrder) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      res.json(subOrder);
    },
  );

  router.delete(
    "/:id",
    [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT)],
    async (req: express.Request, res: express.Response) => {
      const { manager } = getAppDataSource();
      const id = getId(req);

      if (await manager.existsBy(documentEntity, whereDocument(id))) {
        throw new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT);
      }

      const result = await manager.delete(entity, { id });
      if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      res.json(result);
    },
  );

  router.get(
    "/:id/documents",
    [checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW)],
    async (req: express.Request, res: express.Response) => {
      res.json(await getAppDataSource().manager.findBy(documentEntity, whereDocument(getId(req))));
    },
  );

  return router;
}
