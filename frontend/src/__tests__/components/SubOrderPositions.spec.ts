import { flushPromises, mount, shallowMount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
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

test("shows the remaining position after another one was deleted", async () => {
  const wrapper = mount(SubOrderPositions, {
    props: {
      subOrderPositions: ["first", "second"].map((title) => ({
        kind: ArticleKind.heading,
        title,
        description: "",
      })),
      vatDate: new Date(),
      hasAutomaticRentalNote: false,
      onUpdatePositions: (subOrderPositions) => wrapper.setProps({ subOrderPositions }),
    },
    // jsdom has no ResizeObserver, which the Textarea needs
    global: { plugins: [PrimeVue], stubs: { Textarea: true } },
  });

  await wrapper.get("button:has(.pi-times)").trigger("click");
  await flushPromises();

  const titles = wrapper
    .findAll<HTMLInputElement>("[id$='-title']")
    .map((input) => input.element.value);
  expect(titles).toEqual(["second"]);
});

test("passes on a changed position without changing the given one", async () => {
  const position = { kind: ArticleKind.heading, title: "old", description: "" };
  const wrapper = mount(SubOrderPositions, {
    props: { subOrderPositions: [position], vatDate: new Date(), hasAutomaticRentalNote: false },
    global: { plugins: [PrimeVue], stubs: { Textarea: true } },
  });

  await wrapper.get("[id$='-title']").setValue("new");

  expect(wrapper.emitted("updatePositions")).toEqual([[[{ ...position, title: "new" }]]]);
  expect(position.title).toBe("old");
});
