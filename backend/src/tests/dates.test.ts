import { expect, test } from "vitest";

import { getBusinessDate } from "@/helpers/dates";

test("business date is the German calendar date", () => {
  expect(getBusinessDate(new Date("2026-12-02T22:59:59.999Z"))).toBe("2026-12-02");
  expect(getBusinessDate(new Date("2026-12-02T23:00:00.000Z"))).toBe("2026-12-03");
  expect(getBusinessDate(new Date("2026-06-30T22:00:00.000Z"))).toBe("2026-07-01");
});
