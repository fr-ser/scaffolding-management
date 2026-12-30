import { expect, test } from "vitest";

import { getComparableName, getComparablePhone } from "@/queries/duplicates";

test("names are compared without the order, the case and separators", () => {
  expect(getComparableName("Ada", "Müller")).toBe(getComparableName("MÜLLER, ada", null));
  expect(getComparableName("Ada", "Miller")).not.toBe(getComparableName("Anna", "Miller"));
  expect(getComparableName(undefined, " - ")).toBe("");
});

test.each([
  ["0151 / 234-567", "0151234567"],
  ["+49 151 234567", "0151234567"],
  ["+49 (0)151 234567", "0151234567"],
  ["0049151234567", "0151234567"],
  ["+33 616 45 53 09", "33616455309"],
  ["-/-", ""],
  ["0", ""],
  [null, ""],
])("the phone number %s is compared as %j", (phone, expected) => {
  expect(getComparablePhone(phone)).toBe(expected);
});
