import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import { findOpenInvoices } from "@/queries/invoices";
import { findOverdueOrders, findPreparedOrders } from "@/queries/orders";
import { ReportQuery, reportQuery } from "@/schemas/orders";

export const reportRouter = express.Router();

reportRouter.get(
  "/overdue-orders",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_VIEW),
    validateRequest({ query: reportQuery }),
  ],
  async (req: express.Request<object, unknown, unknown, ReportQuery>, res: express.Response) => {
    res.json(await findOverdueOrders(req.query));
  },
);

reportRouter.get(
  "/open-invoices",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_VIEW),
    validateRequest({ query: reportQuery }),
  ],
  async (req: express.Request<object, unknown, unknown, ReportQuery>, res: express.Response) => {
    res.json(await findOpenInvoices(req.query));
  },
);

reportRouter.get(
  "/prepared-orders",
  [validateRequest({ query: reportQuery })],
  async (req: express.Request<object, unknown, unknown, ReportQuery>, res: express.Response) => {
    res.json(await findPreparedOrders(req.query));
  },
);
