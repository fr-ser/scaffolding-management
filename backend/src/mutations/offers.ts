import { getAppDataSource } from "@/db";
import { Offer } from "@/db/entities/offer";
import { OfferItem } from "@/db/entities/order_items";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { OfferCreatePayload, OfferUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

export async function createOffer(payload: OfferCreatePayload): Promise<Offer> {
  const dataSource = getAppDataSource();

  const offer = dataSource.manager.create(Offer, { ...payload });

  await dataSource.transaction(async (transactionalEntityManager) => {
    await transactionalEntityManager.insert(Offer, offer);

    await transactionalEntityManager.insert(
      OfferItem,
      payload.items.map((item) => ({ ...item, offer_id: offer.id })),
    );
  });

  return offer;
}

export async function updateOffer(id: number, payload: OfferUpdatePayload): Promise<Offer> {
  const dataSource = getAppDataSource();

  const payloadWithoutItems = { ...payload, items: undefined, id };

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
      payload.items.map((item) => ({ ...item, offer_id: id })),
    );
  });

  const offer = await dataSource.manager.findOne(Offer, {
    where: { id },
  });

  if (offer == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return offer;
}
