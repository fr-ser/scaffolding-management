import type { OfferItemCreate } from "@/global/types/dataEditTypes";
import type { Order } from "@/global/types/entities";
import { findText } from "@/helpers/utils";

interface SubOrderValues {
  description?: string | null;
  items?: OfferItemCreate[];
}

/** Whether something was written or added: dates, a status or selected invoices alone are quickly set again. */
export function hasSubOrderContent({ description, items = [] }: SubOrderValues): boolean {
  return (
    findText(description, ...items.flatMap((item) => [item.title, item.description])) !==
      undefined || items.some((item) => item.amount != null || item.price != null)
  );
}

/** The user sees the label within the order, so the positions say more than the title of the order. */
export function getSubOrderDraftLabel(
  { description, items = [] }: SubOrderValues,
  order: Order,
): string {
  return findText(...items.map((item) => item.title), description) ?? order.title;
}
