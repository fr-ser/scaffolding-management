import { z } from "zod";

import { OrderItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";
import { ITEM_UNITS } from "@/global/units";

import { reject, text } from "./tool";

// The items of offers, invoices and credit notes in the tools that change them.

const unit = z.enum(ITEM_UNITS);
const price = z.number().describe("Net in euros per unit");
const amount = z
  .number()
  .refine((amount) => amount !== 0, "must not be 0")
  .describe("How many units");

const headingItem = z.strictObject({
  kind: z.literal(ArticleKind.heading),
  title: text,
  description: text,
});
const billableItem = z.strictObject({
  kind: z.literal(ArticleKind.item),
  title: text,
  description: text,
  unit,
  price,
  amount,
});
const item = z.discriminatedUnion("kind", [billableItem, headingItem]);
export const items = z
  .array(item)
  .min(1)
  .describe(
    "The positions in the order they are printed: Artikel = billable, Hinweis = only a text. Take title, description, unit and price from search_articles where an article fits.",
  );
export type Items = z.output<typeof items>;

const changedItem = z.strictObject({
  id: z
    .number()
    .int()
    .optional()
    .describe(
      "The id of a stored item, whose missing fields stay unchanged; without it, the item is new and needs all fields",
    ),
  kind: z
    .enum(ArticleKind)
    .optional()
    .describe("Artikel = billable, Hinweis = only a text, without unit, price and amount"),
  title: text.optional(),
  description: text.optional(),
  unit: unit.optional(),
  price: price.optional(),
  amount: amount.optional(),
});

/** The fields of the update tools for the items. */
export const itemChanges = {
  items: z
    .array(changedItem)
    .optional()
    .describe(
      'All items in the order they are printed, the unchanged ones with only their "id". Leave it out to change none.',
    ),
  removed_item_ids: z
    .array(z.number().int())
    .optional()
    .describe("The ids of the items to remove, only if the user asked for it"),
};
interface ItemChanges {
  items?: z.output<typeof changedItem>[];
  removed_item_ids?: number[];
}

export const CHANGES_ITEMS =
  "To add, change, move or remove items, read them with get_order first and send all of them.";

/**
 * Replaces the changes of the items with all items after the change.
 * The API replaces the items as a whole, so one that the assistant forgot would be lost: this is an error instead.
 */
export function mergeItems<Changes extends ItemChanges>(
  stored: OrderItem[],
  { items: changedItems, removed_item_ids: removedIds = [], ...fields }: Changes,
): Omit<Changes, keyof ItemChanges> & { items?: Items } {
  if (!changedItems && removedIds.length === 0) return fields;

  // the ids have the order in which the items were saved
  const storedIds = stored.map(({ id }) => id).sort((a, b) => a - b);
  const sent =
    changedItems ?? storedIds.filter((id) => !removedIds.includes(id)).map((id) => ({ id }));

  const mentionedIds = [...sent.flatMap(({ id }) => id ?? []), ...removedIds];
  const unknownIds = mentionedIds.filter((id) => !storedIds.includes(id));
  if (unknownIds.length > 0) {
    reject(
      `There are no items with the ids ${unknownIds.join(", ")}: read them again, as the ids are new after every change of the items`,
    );
  }
  if (new Set(mentionedIds).size !== mentionedIds.length) {
    reject("Every item may only be sent or removed once");
  }
  const missingIds = storedIds.filter((id) => !mentionedIds.includes(id));
  if (missingIds.length > 0) {
    reject(
      `The items with the ids ${missingIds.join(", ")} are missing: send them too, or list them in removed_item_ids if the user wants to remove them`,
    );
  }
  if (sent.length === 0) reject("At least one item has to stay");

  const storedById = new Map(stored.map((item) => [item.id, item]));
  return {
    ...fields,
    items: sent.map(({ id, ...changes }, index) => {
      const storedItem = id === undefined ? undefined : toFields(storedById.get(id)!);
      // stored items may be older than the rules for new ones
      if (storedItem && Object.keys(changes).length === 0) return storedItem as Items[number];
      return parseItem({ ...storedItem, ...changes }, index);
    }),
  };
}

/** The fields without those that the item does not have, e.g. the price of a text. */
function toFields({ kind, title, description, unit, price, amount }: OrderItem) {
  return Object.fromEntries(
    Object.entries({ kind, title, description, unit, price, amount }).filter(
      ([, value]) => value != null,
    ),
  );
}

function parseItem(value: object, index: number): Items[number] {
  const { data, error } = item.safeParse(value);
  if (data) return data;
  return reject(
    error.issues
      .map(({ path, message }) => `${["items", index, ...path].join(".")}: ${message}`)
      .join("; "),
  );
}
