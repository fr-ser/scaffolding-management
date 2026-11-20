import { expect, test } from "vitest";

import { validateDate } from "@/helpers/validateDates";

test("date-only validation accepts calendar dates but rejects timestamps and invalid dates", () => {
  expect(() => validateDate("2020-12-31", "Service date", { dateOnly: true })).not.toThrow();
  expect(() => validateDate("2024-02-29", "Service date", { dateOnly: true })).not.toThrow();
  expect(() =>
    validateDate("2020-12-31T12:30:00.000Z", "Service date", { dateOnly: true }),
  ).toThrow();
  expect(() => validateDate("2024-02-30", "Service date", { dateOnly: true })).toThrow();
  expect(() => validateDate("2020-12-31T12:30:00.000Z", "Invoice date")).not.toThrow();
});
