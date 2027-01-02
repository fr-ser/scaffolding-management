import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import { findOverdueOrders, findPreparedOrders } from "@/queries/orders";
import { ListQuery, listQuery } from "@/schemas/common";

export const reportRouter = express.Router();

reportRouter.get(
  "/overdue-orders",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_VIEW),
    validateRequest({ query: listQuery }),
  ],
  async (req: express.Request<object, unknown, unknown, ListQuery>, res: express.Response) => {
    res.json(await findOverdueOrders(req.query));
  },
);

reportRouter.get(
  "/prepared-orders",
  [checkPermissionMiddleware(UserPermissions.ORDERS_VIEW), validateRequest({ query: listQuery })],
  async (req: express.Request<object, unknown, unknown, ListQuery>, res: express.Response) => {
    res.json(await findPreparedOrders(req.query));
  },
);
