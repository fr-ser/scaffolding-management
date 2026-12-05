import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { OfferDocumentItem } from "@/db/entities/document_items";
import { OfferDocument } from "@/db/entities/documents";
import { Offer } from "@/db/entities/offer";
import { OfferItem } from "@/db/entities/order_items";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { getBusinessDate } from "@/helpers/dates";
import { findFirstUnusedNumber } from "@/helpers/findFirstUnusedNumber";
import { validateItemUnits } from "@/helpers/validateItems";
import { validateParam, validateRequest } from "@/helpers/validateRequest";
import { numericId } from "@/schemas/common";
import {
  OfferCreatePayload,
  OfferUpdatePayload,
  offerCreatePayload,
  offerUpdatePayload,
} from "@/schemas/orders";

export const offersRouter = express.Router();
offersRouter.param("id", validateParam(numericId));

offersRouter.get(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_VIEW)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const offer = await dataSource.manager.findOne(Offer, {
      where: { id: parseInt(id) },
    });

    if (!offer) next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
    else res.json(offer);
  },
);

offersRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: offerCreatePayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const dataSource = getAppDataSource();
    const payload = req.body as OfferCreatePayload;

    validateItemUnits(payload.items);
    const offer = dataSource.manager.create(Offer, { ...payload });

    try {
      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.insert(Offer, offer);

        await transactionalEntityManager
          .createQueryBuilder()
          .insert()
          .into(OfferItem)
          .values(
            payload.items.map((item) => {
              return {
                kind: item.kind,
                title: item.title,
                description: item.description,
                unit: item.unit,
                price: item.price,
                amount: item.amount,
                offer_id: offer.id,
              };
            }),
          )
          .execute();
      });

      res.json(offer);
    } catch (error) {
      next(error);
      return;
    }
  },
);

offersRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: offerUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const offerId = parseInt(id);
    const payload = req.body as OfferUpdatePayload;
    const dataSource = getAppDataSource();

    validateItemUnits(payload.items);
    const payloadWithoutItems = { ...payload, items: undefined, id: offerId };

    try {
      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.save(Offer, payloadWithoutItems);

        if (payload.items == null) return;

        await transactionalEntityManager.delete(OfferItem, {
          offer_id: payloadWithoutItems.id,
        });

        await transactionalEntityManager
          .createQueryBuilder()
          .insert()
          .into(OfferItem)
          .values(
            payload.items.map((item) => {
              return {
                kind: item.kind,
                title: item.title,
                description: item.description,
                unit: item.unit,
                price: item.price,
                amount: item.amount,
                offer_id: offerId,
              };
            }),
          )
          .execute();
      });
    } catch (error) {
      next(error);
      return;
    }

    const offer = await dataSource.manager.findOne(Offer, {
      where: { id: offerId },
    });

    if (offer == null) next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
    else res.json(offer);
  },
);

offersRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();

    const documentCount = await dataSource.manager.countBy(OfferDocument, {
      offer_id: parseInt(id),
    });
    if (documentCount > 0) {
      next(new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT));
      return;
    }

    try {
      res.json(await dataSource.manager.delete(Offer, { id }));
    } catch (error) {
      next(error);
    }
  },
);

offersRouter.get(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    res.json(
      await dataSource.manager.find(OfferDocument, {
        where: { offer_id: parseInt(id) },
      }),
    );
  },
);

offersRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const offer = await dataSource.manager.findOne(Offer, {
      where: { id: parseInt(id) },
      relations: { order: { client: true }, items: true },
    });
    if (!offer) {
      next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
      return;
    }

    const documentsOfTheMonth = await dataSource.manager.query(`
      SELECT id from offer_document where id LIKE 'A${offer.offer_date.substring(0, 7)}-%'
    `);
    const firstUnusedNumber = findFirstUnusedNumber(
      documentsOfTheMonth.map((doc: { id: string }) => doc.id),
    );

    try {
      const document = dataSource.manager.create(OfferDocument, {
        id: `A${offer.offer_date.substring(0, 7)}-${String(firstUnusedNumber).padStart(2, "0")}`,
        order_id: offer.order_id,
        creation_date: getBusinessDate(),
        client_id: offer.order.client_id,
        client_email: offer.order.client.email,
        client_company_name: offer.order.client.company_name,
        client_first_name: offer.order.client.first_name,
        client_last_name: offer.order.client.last_name,
        client_street_and_number: offer.order.client.street_and_number,
        client_postal_code: offer.order.client.postal_code,
        client_city: offer.order.client.city,
        client_country: offer.order.client.country || "DE",
        client_vat_id: offer.order.client.vat_id,
        client_reverse_vat: offer.order.client.reverse_vat ?? false,
        order_title: offer.order.title,
        offer_id: offer.id,
        offer_date: offer.offer_date,
        offer_valid_until: offer.offer_valid_until,
      });

      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.insert(OfferDocument, document);

        await transactionalEntityManager
          .createQueryBuilder()
          .insert()
          .into(OfferDocumentItem)
          .values(
            offer.items.map((item) => {
              return {
                offer_document_id: document.id,
                kind: item.kind,
                title: item.title,
                description: item.description,
                unit: item.unit,
                price: item.price,
                amount: item.amount,
              };
            }),
          )
          .execute();
      });

      res.json(document);
    } catch (error) {
      next(error);
      return;
    }
  },
);
