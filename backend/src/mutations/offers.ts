import { getAppDataSource } from "@/db";
import { OfferDocumentItem } from "@/db/entities/document_items";
import { OfferDocument } from "@/db/entities/documents";
import { Offer } from "@/db/entities/offer";
import { OfferItem } from "@/db/entities/order_items";
import { DocumentKind, OfferStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { insertWithItems, updateWithItems } from "@/mutations/subOrders";
import { OfferCreatePayload, OfferUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

const tables = { entity: Offer, itemEntity: OfferItem, itemForeignKey: "offer_id" };

export function createOffer(payload: OfferCreatePayload): Promise<Offer> {
  return insertWithItems(tables, payload);
}

export function updateOffer(id: number, payload: OfferUpdatePayload): Promise<Offer> {
  return updateWithItems(tables, id, payload);
}

/** Issues the offer: its document is what the client receives. */
export async function createOfferDocument(id: number): Promise<OfferDocument> {
  const dataSource = getAppDataSource();
  const offer = await dataSource.manager.findOne(Offer, {
    where: { id },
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
    if (offer.status === OfferStatus.initial) {
      await transactionalEntityManager.update(Offer, id, { status: OfferStatus.created });
    }
  });

  return document;
}
