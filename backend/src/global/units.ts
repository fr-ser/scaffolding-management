/**
 * The UN/ECE Recommendation 20 code "one", used in e-invoices for units without an exact code.
 */
export const GENERIC_UNIT_CODE = "C62";

/**
 * The units a user can choose for an article or a billable line item,
 * each with its UN/ECE Recommendation 20 code used in e-invoices.
 * Units used to be free text, so older records can still hold other values.
 * Units without an exact code use the generic code "C62" ("one"),
 * and e-invoices name the actual unit in a line note.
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
  // sides of a building
  Seiten: GENERIC_UNIT_CODE,
  // "/Wo" ("pro Woche"): the base unit times weeks of rental, e.g. 20 m for 3 weeks is 60 m/Wo
  "lfm/Wo": GENERIC_UNIT_CODE,
  "m/Wo": GENERIC_UNIT_CODE,
  "m²/Wo": GENERIC_UNIT_CODE,
  "Stk/Wo": GENERIC_UNIT_CODE,
  "stgm/Wo": GENERIC_UNIT_CODE,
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
 * The e-invoice unit code of a standard or legacy unit, or the generic code for any other unit.
 */
export function getItemUnitCode(unit: string) {
  const standardUnit = isItemUnit(unit) ? unit : LEGACY_ITEM_UNITS.get(unit);
  return standardUnit ? ITEM_UNIT_CODES[standardUnit] : GENERIC_UNIT_CODE;
}
