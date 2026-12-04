/**
 * The units a user can choose for an article or a billable line item.
 * Units used to be free text, so older records can still hold other values.
 */
export const ITEM_UNITS = [
  "lfm",
  "m²",
  "m³",
  "stgm",
  "Stk",
  "Std",
  "KW",
  "pauschal",
  "lfm/Wo",
  "m²/Wo",
  "Stk/Wo",
  "stgm/Wo",
] as const;

export type ItemUnit = (typeof ITEM_UNITS)[number];

export function isItemUnit(value: string): value is ItemUnit {
  return (ITEM_UNITS as readonly string[]).includes(value);
}
