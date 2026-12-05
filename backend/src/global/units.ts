/**
 * The units a user can choose for an article or a billable line item,
 * each with its UN/ECE Recommendation 20 code used in e-invoices.
 * Units used to be free text, so older records can still hold other values.
 */
export const ITEM_UNIT_CODES = {
  // "laufender Meter": metre of length, e.g. along a facade
  lfm: "MTR",
  m: "MTR",
  "m²": "MTK",
  "m³": "MTQ",
  // "Steigmeter": metre of height, e.g. of a stair tower
  stgm: "MTR",
  // "Stück": piece
  Stk: "H87",
  // "Stunde": hour
  Std: "HUR",
  // "Kalenderwoche": calendar week of rental
  KW: "WEE",
  // lump sum
  pauschal: "LS",
  // sides of a building; there is no specific code, so "one" is used
  Seiten: "C62",
  // "/Wo" ("pro Woche"): the base unit per week of rental.
  // E-invoices have no combined codes, so they carry the base unit.
  "lfm/Wo": "MTR",
  "m/Wo": "MTR",
  "m²/Wo": "MTK",
  "Stk/Wo": "H87",
  "stgm/Wo": "MTR",
} as const;

export type ItemUnit = keyof typeof ITEM_UNIT_CODES;

export const ITEM_UNITS = Object.keys(ITEM_UNIT_CODES) as ItemUnit[];

export function isItemUnit(value: string): value is ItemUnit {
  return Object.prototype.hasOwnProperty.call(ITEM_UNIT_CODES, value);
}

/**
 * Free-text units found in issued documents, which stay unchanged, mapped to the standard unit.
 */
export const LEGACY_ITEM_UNITS = new Map<string, ItemUnit>([
  ["Stck", "Stk"],
  ["St", "Stk"],
  ["kw", "KW"],
  ["Pauschal", "pauschal"],
  ["psch", "pauschal"],
  ["Puschal", "pauschal"],
  ["Pausschal", "pauschal"],
  ["Paushal", "pauschal"],
  ["Pauchal", "pauschal"],
  ["mWo", "m/Wo"],
  ["lfmWo", "lfm/Wo"],
  ["lfm/w", "lfm/Wo"],
  ["m²Wo", "m²/Wo"],
  ["Stck/W", "Stk/Wo"],
  ["StWo", "Stk/Wo"],
]);

/**
 * The e-invoice unit code of a standard or legacy unit.
 * Any other unit falls back to "C62" ("one"), the generic code for a counted unit.
 */
export function getItemUnitCode(unit: string) {
  const standardUnit = isItemUnit(unit) ? unit : LEGACY_ITEM_UNITS.get(unit);
  return standardUnit ? ITEM_UNIT_CODES[standardUnit] : "C62";
}
