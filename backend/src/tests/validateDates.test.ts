import { expect, test } from "vitest";

import { validateDate } from "@/helpers/validateDates";

test("date validation accepts calendar dates but rejects timestamps and invalid dates", () => {
  expect(() => validateDate("2020-12-31", "Service date")).not.toThrow();
  expect(() => validateDate("2024-02-29", "Service date")).not.toThrow();
  expect(() => validateDate("2020-12-31T12:30:00.000Z", "Service date")).toThrow();
  expect(() => validateDate("2020-12-31T00:00:00Z", "Service date")).toThrow();
  expect(() => validateDate("2024-02-30", "Service date")).toThrow();
  expect(() => validateDate(20201231, "Service date")).toThrow();
});
