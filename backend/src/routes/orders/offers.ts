import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { OfferDocument } from "@/db/entities/documents";
import { Offer } from "@/db/entities/offer";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import { createOffer, createOfferDocument, updateOffer } from "@/mutations/offers";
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
    res.json(await createOffer(req.body as OfferCreatePayload));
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
    res.json(await updateOffer(parseInt(id), req.body as OfferUpdatePayload));
  },
);

offersRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    res.json(await createOfferDocument(parseInt(id)));
  },
);
