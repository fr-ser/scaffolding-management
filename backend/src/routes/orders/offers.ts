import { OfferDocument } from "@/db/entities/documents";
import { Offer } from "@/db/entities/offer";
import { createOffer, createOfferDocument, updateOffer } from "@/mutations/offers";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import { offerCreatePayload, offerUpdatePayload } from "@/schemas/orders";

export const offersRouter = createSubOrderRouter({
  entity: Offer,
  documentEntity: OfferDocument,
  documentForeignKey: "offer_id",
  createSchema: offerCreatePayload,
  updateSchema: offerUpdatePayload,
  create: createOffer,
  update: updateOffer,
  createDocument: createOfferDocument,
});
