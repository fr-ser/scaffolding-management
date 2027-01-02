import express from "express";
import basicAuth from "express-basic-auth";
import { Not } from "typeorm";

import { checkPermissionMiddleware, getPermissionsForUser } from "@/authorization";
import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { DocumentKind, OverdueNoticePaymentStatus, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";
import { logError } from "@/helpers/logging";
import { validateParam, validateRequest } from "@/helpers/validateRequest";
import { createOrder, updateOrder } from "@/mutations/orders";
import { findOrder, findOrders } from "@/queries/orders";
import { attachmentsRouter, deleteAttachments } from "@/routes/orders/attachments";
import { creditNotesRouter } from "@/routes/orders/credit_notes";
import { invoicesRouter } from "@/routes/orders/invoices";
import { offersRouter } from "@/routes/orders/offers";
import { overdueNoticesRouter } from "@/routes/orders/overdue_notices";
import { reportRouter } from "@/routes/orders/reports";
import { pathSegment } from "@/schemas/documents";
import {
  OrderCreatePayload,
  OrderDocumentsQuery,
  OrderListQuery,
  OrderUpdatePayload,
  orderCreatePayload,
  orderDocumentsQuery,
  orderListQuery,
  orderUpdatePayload,
} from "@/schemas/orders";

export const ordersRouter = express.Router();

ordersRouter.get(
  "",
  [
    checkPermissionMiddleware(UserPermissions.ORDERS_VIEW),
    validateRequest({ query: orderListQuery }),
  ],
  async (req: express.Request<object, unknown, unknown, OrderListQuery>, res: express.Response) => {
    const permissions = getPermissionsForUser(
      (req as unknown as basicAuth.IBasicAuthedRequest).auth.user,
    );
    if (req.query.detailed && !permissions.includes(UserPermissions.SUB_ORDERS_VIEW)) {
      throw new ApiError(ErrorCode.WRONG_ROLE, 403);
    }
    res.json(await findOrders(req.query));
  },
);

ordersRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.ORDERS_CREATE_DELETE),
    validateRequest({ body: orderCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    res.json(await createOrder(req.body as OrderCreatePayload));
  },
);

ordersRouter.get(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.ORDERS_VIEW)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const permissions = getPermissionsForUser((req as basicAuth.IBasicAuthedRequest).auth.user);
    const order = await findOrder(id, {
      withSubOrders: permissions.includes(UserPermissions.SUB_ORDERS_VIEW),
    });
    if (!order) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(order);
  },
);

ordersRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.ORDERS_UPDATE),
    validateRequest({ body: orderUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    await updateOrder(id, req.body as OrderUpdatePayload);
    res.json(await findOrder(id, { withSubOrders: true }));
  },
);

ordersRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.ORDERS_CREATE_DELETE)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    let wasDeleted: boolean;
    try {
      wasDeleted = await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.delete(OverdueNotice, { order_id: id });
        await transactionalEntityManager.delete(Invoice, { order_id: id });
        await transactionalEntityManager.delete(CreditNote, { order_id: id });
        await transactionalEntityManager.delete(Offer, { order_id: id });
        const { affected } = await transactionalEntityManager.delete(Order, { id });
        return Boolean(affected);
      });
    } catch (error) {
      if (!isSQLiteConstraintError(error)) throw error;

      const subOrderCounts = await Promise.all([
        dataSource.manager.countBy(InvoiceDocument, { order_id: id }),
        dataSource.manager.countBy(OfferDocument, { order_id: id }),
        dataSource.manager.countBy(OverdueNoticeDocument, { order_id: id }),
        dataSource.manager.countBy(CreditNoteDocument, { order_id: id }),
      ]);

      if (subOrderCounts.reduce((a, b) => a + b, 0) > 0) {
        throw new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT);
      }
      throw error;
    }

    try {
      if (wasDeleted) await deleteAttachments(id);
    } catch (error) {
      // the order is already deleted, so the request has not failed
      logError(`Could not delete the attachments of the deleted order ${id}`, error);
    }

    res.sendStatus(200);
  },
);

ordersRouter.get(
  "/:id/documents",
  [
    checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW),
    validateRequest({ query: orderDocumentsQuery }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const { withItems, kind, unpaid } = req.query as OrderDocumentsQuery;

    const dataSource = getAppDataSource();

    const promises = [];

    if (kind == undefined || kind == DocumentKind.offer) {
      promises.push(
        dataSource.manager.find(OfferDocument, {
          where: {
            offer: { order_id: id },
          },
          order: { id: "ASC" },
          relations: { items: withItems },
        }),
      );
    }
    if (kind == undefined || kind == DocumentKind.invoice) {
      promises.push(
        dataSource.manager.find(InvoiceDocument, {
          where: {
            invoice: {
              order_id: id,
              ...(unpaid && { status: Not(PaymentStatus.paid) }),
            },
          },
          order: { id: "ASC" },
          relations: { items: withItems },
        }),
      );
    }
    if (kind == undefined || kind == DocumentKind.creditNote) {
      promises.push(
        dataSource.manager.find(CreditNoteDocument, {
          where: {
            credit_note: { order_id: id },
          },
          order: { id: "ASC" },
          relations: { items: withItems },
        }),
      );
    }
    if (kind == undefined || kind == DocumentKind.overdueNotice) {
      promises.push(
        dataSource.manager.find(OverdueNoticeDocument, {
          where: {
            overdue_notice: {
              order_id: id,
              ...(unpaid && { payment_status: Not(OverdueNoticePaymentStatus.paid) }),
            },
          },
          order: { id: "ASC" },
          relations: { invoice_documents: withItems },
        }),
      );
    }
    const allDataResult = await Promise.all(promises);
    res.json(allDataResult.flat());
  },
);

ordersRouter.param("orderId", validateParam(pathSegment));
ordersRouter.use("/:orderId/attachments", attachmentsRouter);
ordersRouter.use("/invoices", invoicesRouter);
ordersRouter.use("/offers", offersRouter);
ordersRouter.use("/overdue_notices", overdueNoticesRouter);
ordersRouter.use("/credit_notes", creditNotesRouter);
ordersRouter.use("/reports", reportRouter);
