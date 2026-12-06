import express from "express";
import basicAuth from "express-basic-auth";
import { FindOptionsRelations, Not } from "typeorm";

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
import { ErrorCode, PaginationResponse, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";
import { validateParam, validateRequest } from "@/helpers/validateRequest";
import { attachmentsRouter } from "@/routes/orders/attachments";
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
  [validateRequest({ query: orderListQuery })],
  async (
    req: express.Request<object, unknown, unknown, OrderListQuery>,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const { skip, take, search, detailed, clientId } = req.query;

    const dataSource = getAppDataSource();

    let databaseQuery = dataSource
      .getRepository(Order)
      .createQueryBuilder("order")
      .orderBy("order.created_at", "DESC")
      .limit(take)
      .offset(skip);

    if (detailed) {
      const permissions = getPermissionsForUser(
        (req as unknown as basicAuth.IBasicAuthedRequest).auth.user,
      );
      if (!permissions.includes(UserPermissions.SUB_ORDERS_VIEW)) {
        next(new ApiError(ErrorCode.WRONG_ROLE, 403));
        return;
      }
      databaseQuery = databaseQuery.leftJoinAndSelect("order.client", "client");
    }

    if (detailed) {
      // here we join all sub orders as they are not filtered
      databaseQuery = databaseQuery.leftJoinAndSelect("order.offers", "offers");
      databaseQuery = databaseQuery.leftJoinAndSelect("order.overdue_notices", "overdue_notices");
      databaseQuery = databaseQuery.leftJoinAndSelect("order.invoices", "invoices");
      databaseQuery = databaseQuery.leftJoinAndSelect("order.credit_notes", "credit_notes");
    }

    if (search) {
      databaseQuery = databaseQuery.andWhere(
        "(order.id LIKE CONCAT('%',:idSearch, '%') OR order.title LIKE CONCAT('%',:titleSearch, '%'))",
        {
          idSearch: search,
          titleSearch: search,
        },
      );
    }

    if (clientId) {
      databaseQuery = databaseQuery.andWhere("order.client_id = :clientId", { clientId });
    }

    const result = await databaseQuery.getManyAndCount();

    res.json({ data: result[0], totalCount: result[1] } as PaginationResponse<Order>);
  },
);

ordersRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.ORDERS_CREATE_DELETE),
    validateRequest({ body: orderCreatePayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const dataSource = getAppDataSource();
    const payload = req.body as OrderCreatePayload;
    try {
      const maxId = await dataSource.manager.query(
        `SELECT max(cast(substr(id,2) as integer)) as max_id from "order"`,
      );
      const order = dataSource.manager.create(Order, {
        ...payload,
        id: `A${maxId[0].max_id + 1}`,
      });
      const results = await dataSource.manager.save(Order, order);
      res.json(results);
    } catch (error) {
      next(error);
    }
  },
);

ordersRouter.get(
  "/:id",
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();

    const permissions = getPermissionsForUser((req as basicAuth.IBasicAuthedRequest).auth.user);
    let relations = { client: true } as FindOptionsRelations<Order>;

    if (permissions.includes(UserPermissions.SUB_ORDERS_VIEW)) {
      relations = {
        client: true,
        offers: { items: true },
        overdue_notices: { invoice_documents: { items: true }, documents: true },
        invoices: { items: true, documents: true },
        credit_notes: { items: true },
      };
    }

    const order = await dataSource.manager.findOne(Order, {
      relations,
      where: { id },
    });
    if (!order) {
      next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
    } else res.json(order);
  },
);

ordersRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.ORDERS_UPDATE),
    validateRequest({ body: orderUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const payload = req.body as OrderUpdatePayload;
    let order: Order | null;

    try {
      if (Object.keys(payload).length > 0) await dataSource.manager.update(Order, id, payload);
      order = await dataSource.manager.findOne(Order, {
        relations: {
          client: true,
          offers: { items: true },
          overdue_notices: { invoice_documents: { items: true }, documents: true },
          invoices: { items: true, documents: true },
          credit_notes: { items: true },
        },
        where: { id },
      });
    } catch (error) {
      next(error);
      return;
    }

    if (order != null) res.json(order);
    else next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
  },
);

ordersRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.ORDERS_CREATE_DELETE)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    try {
      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.delete(OverdueNotice, { order_id: id });
        await transactionalEntityManager.delete(Invoice, { order_id: id });
        await transactionalEntityManager.delete(CreditNote, { order_id: id });
        await transactionalEntityManager.delete(Offer, { order_id: id });
        await transactionalEntityManager.delete(Order, { id });
      });
    } catch (error) {
      if (!isSQLiteConstraintError(error)) {
        next(error);
        return;
      }

      const subOrderCounts = await Promise.all([
        dataSource.manager.countBy(InvoiceDocument, { order_id: id }),
        dataSource.manager.countBy(OfferDocument, { order_id: id }),
        dataSource.manager.countBy(OverdueNoticeDocument, { order_id: id }),
        dataSource.manager.countBy(CreditNoteDocument, { order_id: id }),
      ]);

      if (subOrderCounts.reduce((a, b) => a + b, 0) > 0) {
        next(new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT));
      } else {
        next(error);
      }
      return;
    }

    res.sendStatus(201);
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
          relations: withItems ? ["items"] : [],
        }),
      );
    }
    if (kind == undefined || kind == DocumentKind.invoice) {
      promises.push(
        dataSource.manager.find(InvoiceDocument, {
          where: {
            invoice: {
              order_id: id,
              status: unpaid ? Not(PaymentStatus.paid) : undefined,
            },
          },
          order: { id: "ASC" },
          relations: withItems ? ["items"] : [],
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
          relations: withItems ? ["items"] : [],
        }),
      );
    }
    if (kind == undefined || kind == DocumentKind.overdueNotice) {
      promises.push(
        dataSource.manager.find(OverdueNoticeDocument, {
          where: {
            overdue_notice: {
              order_id: id,
              payment_status: unpaid ? Not(OverdueNoticePaymentStatus.paid) : undefined,
            },
          },
          order: { id: "ASC" },
          relations: withItems ? ["invoice_documents"] : [],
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
