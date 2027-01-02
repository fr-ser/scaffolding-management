import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { Order } from "@/db/entities/order";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";
import { validateRequest } from "@/helpers/validateRequest";
import { createClient, updateClient } from "@/mutations/clients";
import { findClient, findClients } from "@/queries/clients";
import { ClientPayload, clientPayload } from "@/schemas/clients";
import { ListQuery, listQuery } from "@/schemas/common";

export const clientsRouter = express.Router();

clientsRouter.get(
  "/",
  [checkPermissionMiddleware(UserPermissions.CLIENTS_VIEW), validateRequest({ query: listQuery })],
  async (req: express.Request<object, unknown, unknown, ListQuery>, res: express.Response) => {
    res.json(await findClients(req.query));
  },
);

clientsRouter.post(
  "/",
  [
    checkPermissionMiddleware(UserPermissions.CLIENTS_EDIT),
    validateRequest({ body: clientPayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    res.json(await createClient(req.body as ClientPayload));
  },
);

clientsRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.CLIENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    try {
      const result = await dataSource.manager.delete(Client, { id });
      if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      res.json(result);
    } catch (error) {
      if (!isSQLiteConstraintError(error)) throw error;

      const ordersCount = await dataSource.manager.countBy(Order, {
        client_id: id,
      });
      if (ordersCount > 0) throw new ApiError(ErrorCode.FK_CONSTRAINT_ORDER);
      throw error;
    }
  },
);

clientsRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.CLIENTS_EDIT),
    validateRequest({ body: clientPayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    res.json(await updateClient(id, req.body as ClientPayload));
  },
);

clientsRouter.get(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.CLIENTS_VIEW)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const client = await findClient(id);
    if (!client) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(client);
  },
);
