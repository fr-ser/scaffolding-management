/**
 * The units a user can choose for an article or a billable line item.
 * Units used to be free text, so older records can still hold other values.
 */
export const ITEM_UNITS = [
  // "laufender Meter": metre of length, e.g. along a facade
  "lfm",
  "m²",
  "m³",
  // "Steigmeter": metre of height, e.g. of a stair tower
  "stgm",
  // "Stück": piece
  "Stk",
  // "Stunde": hour
  "Std",
  // "Kalenderwoche": calendar week of rental
  "KW",
  // lump sum
  "pauschal",
  // "/Wo" ("pro Woche"): the base unit per week of rental
  "lfm/Wo",
  "m²/Wo",
  "Stk/Wo",
  "stgm/Wo",
] as const;

export type ItemUnit = (typeof ITEM_UNITS)[number];

export function isItemUnit(value: string): value is ItemUnit {
  return (ITEM_UNITS as readonly string[]).includes(value);
}
