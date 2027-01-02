import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { validateRequest } from "@/helpers/validateRequest";
import { createClient, deleteClient, updateClient } from "@/mutations/clients";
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
    res.json(await deleteClient(id));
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
