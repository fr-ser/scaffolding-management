import { shallowMount } from "@vue/test-utils";
import { expect, test } from "vitest";

import SubOrderItem from "@/components/orders/SubOrderItem.vue";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import { ArticleKind } from "@/global/types/appTypes";

test("uses the selected calendar date for VAT totals and line items", () => {
  const wrapper = shallowMount(SubOrderPositions, {
    props: {
      vatDate: new Date(2020, 11, 31, 12),
      hasAutomaticRentalNote: false,
      subOrderPositions: [
        { kind: ArticleKind.item, title: "Work", description: "", price: 100, amount: 1 },
      ],
    },
  });

  expect(wrapper.text()).toContain("116,00");
  expect(wrapper.findComponent(SubOrderItem).props("vatDate")).toBe("2020-12-31");
});
