import express from "express";
import { EntityTarget, FindOptionsWhere, ObjectLiteral } from "typeorm";
import { z } from "zod";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { validateParam, validateRequest } from "@/helpers/validateRequest";
import { Payload, numericId } from "@/schemas/common";

/** Creates the router of one kind of sub-order (offers, invoices, credit notes or overdue notices). */
export function createSubOrderRouter<
  CreateSchema extends z.ZodType,
  UpdateSchema extends z.ZodType,
>(options: {
  entity: EntityTarget<ObjectLiteral>;
  documentEntity: EntityTarget<ObjectLiteral>;
  /** The column of the document entity with the ID of the sub-order */
  documentForeignKey: string;
  createSchema: CreateSchema;
  updateSchema: UpdateSchema;
  create: (payload: Payload<CreateSchema>) => Promise<ObjectLiteral>;
  update: (id: number, payload: Payload<UpdateSchema>) => Promise<ObjectLiteral>;
  /** Issues the sub-order, which creates its document */
  createDocument: (id: number) => Promise<ObjectLiteral>;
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

  router.post(
    "",
    [
      checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
      validateRequest({ body: options.createSchema }),
    ],
    async (req: express.Request, res: express.Response) => {
      res.json(await options.create(req.body as Payload<CreateSchema>));
    },
  );

  router.patch(
    "/:id",
    [
      checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
      validateRequest({ body: options.updateSchema }),
    ],
    async (req: express.Request, res: express.Response) => {
      res.json(await options.update(getId(req), req.body as Payload<UpdateSchema>));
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

  router.post(
    "/:id/documents",
    [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
    async (req: express.Request, res: express.Response) => {
      res.json(await options.createDocument(getId(req)));
    },
  );

  return router;
}
