import { describe, expect, it, vi } from "vitest";

import { useArticleValidation } from "@/composables/useArticleLogic";
import { useOfferValidation } from "@/composables/useOrderLogic";
import { ArticleKind } from "@/global/types/appTypes";
import type { Article } from "@/global/types/entities";

const showNotification = vi.fn();
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));

describe("unit validation", () => {
  const article = { id: "Art1", kind: ArticleKind.item, title: "Work", description: "Service" };

  it("requires a unit from the list for billable articles", () => {
    const { validateAndCleanPayload } = useArticleValidation();
    expect(validateAndCleanPayload({ ...article, unit: "Stk" } as Article)?.unit).toBe("Stk");
    for (const unit of [undefined, "Stck"]) {
      expect(validateAndCleanPayload({ ...article, unit } as Article)).toBeNull();
    }
  });

  it("rejects outdated units of line items", () => {
    const { validateAndCleanPayload } = useOfferValidation();
    const offer = {
      order_id: "order-1",
      offer_date: "2024-02-01",
      offer_valid_until: "2024-03-01",
      items: [{ ...article, amount: 1, price: 10, unit: "Stck" }],
    };
    expect(validateAndCleanPayload(offer)).toBeNull();
    expect(showNotification).toHaveBeenLastCalledWith(
      'Position 1: Die Einheit "Stck" ist veraltet. Bitte eine Einheit aus der Liste wählen',
      "error",
    );

    offer.items[0].unit = "Stk";
    expect(validateAndCleanPayload(offer)?.items[0].unit).toBe("Stk");
  });

  it("accepts a price of 0 but not a missing price or a quantity of 0", () => {
    const { validateAndCleanPayload } = useOfferValidation();
    const offerWith = (item: { amount?: number; price?: number }) => ({
      order_id: "order-1",
      offer_date: "2024-02-01",
      offer_valid_until: "2024-03-01",
      items: [{ ...article, unit: "Stk", ...item }],
    });
    expect(validateAndCleanPayload(offerWith({ amount: 1, price: 0 }))?.items[0].price).toBe(0);
    expect(validateAndCleanPayload(offerWith({ amount: 1 }))).toBeNull();
    expect(validateAndCleanPayload(offerWith({ amount: 0, price: 10 }))).toBeNull();
  });
});
