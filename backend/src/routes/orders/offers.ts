import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { OfferDocumentItem } from "@/db/entities/document_items";
import { OfferDocument } from "@/db/entities/documents";
import { Offer } from "@/db/entities/offer";
import { OfferItem } from "@/db/entities/order_items";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { validateRequest } from "@/helpers/validateRequest";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import {
  OfferCreatePayload,
  OfferUpdatePayload,
  offerCreatePayload,
  offerUpdatePayload,
} from "@/schemas/orders";

export const offersRouter = createSubOrderRouter({
  entity: Offer,
  documentEntity: OfferDocument,
  documentForeignKey: "offer_id",
});

offersRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: offerCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const dataSource = getAppDataSource();
    const payload = req.body as OfferCreatePayload;

    const offer = dataSource.manager.create(Offer, { ...payload });

    await dataSource.transaction(async (transactionalEntityManager) => {
      await transactionalEntityManager.insert(Offer, offer);

      await transactionalEntityManager.insert(
        OfferItem,
        payload.items.map((item) => ({ ...item, offer_id: offer.id })),
      );
    });

    res.json(offer);
  },
);

offersRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: offerUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const offerId = parseInt(id);
    const payload = req.body as OfferUpdatePayload;
    const dataSource = getAppDataSource();

    const payloadWithoutItems = { ...payload, items: undefined, id: offerId };

    await dataSource.transaction(async (transactionalEntityManager) => {
      // save() would insert a missing record instead of failing
      if (!(await transactionalEntityManager.existsBy(Offer, { id: payloadWithoutItems.id }))) {
        throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      }
      await transactionalEntityManager.save(Offer, payloadWithoutItems);

      if (payload.items == null) return;

      await transactionalEntityManager.delete(OfferItem, {
        offer_id: payloadWithoutItems.id,
      });

      await transactionalEntityManager.insert(
        OfferItem,
        payload.items.map((item) => ({ ...item, offer_id: offerId })),
      );
    });

    const offer = await dataSource.manager.findOne(Offer, {
      where: { id: offerId },
    });

    if (offer == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(offer);
  },
);

offersRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const offer = await dataSource.manager.findOne(Offer, {
      where: { id: parseInt(id) },
      relations: { order: { client: true }, items: true },
    });
    if (!offer) {
      throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    }

    const document = dataSource.manager.create(OfferDocument, {
      ...copyOrderData(offer.order),
      id: await getNextDocumentId(dataSource.manager, DocumentKind.offer, offer.offer_date),
      offer_id: offer.id,
      offer_date: offer.offer_date,
      offer_valid_until: offer.offer_valid_until,
    });

    await dataSource.transaction(async (transactionalEntityManager) => {
      await transactionalEntityManager.insert(OfferDocument, document);

      await transactionalEntityManager.insert(
        OfferDocumentItem,
        copyItems(offer.items, { offer_document_id: document.id }),
      );
    });

    res.json(document);
  },
);
