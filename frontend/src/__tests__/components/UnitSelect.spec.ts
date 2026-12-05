import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";

import UnitSelect from "@/components/common/UnitSelect.vue";
import { ITEM_UNITS } from "@/global/units";

const SelectStub = defineComponent({
  props: { options: { type: Array, required: true } },
  template: `<ul><li v-for="option in options" :key="option.value" :data-value="option.value">{{ option.label }}</li></ul>`,
});

function getOptions(modelValue: string | undefined) {
  const wrapper = mount(UnitSelect, {
    props: { modelValue, inputId: "unit" },
    global: { stubs: { Select: SelectStub } },
  });
  return wrapper.findAll("li").map((item) => ({
    label: item.text(),
    value: item.attributes("data-value"),
  }));
}

describe("UnitSelect", () => {
  it("offers only the fixed units", () => {
    expect(getOptions("m²").map((option) => option.value)).toEqual([...ITEM_UNITS]);
    expect(getOptions(undefined).map((option) => option.value)).toEqual([...ITEM_UNITS]);
  });

  it("keeps a legacy unit selectable and marks it as outdated", () => {
    const options = getOptions("Stck");
    expect(options[0]).toEqual({ label: "Stck (veraltet)", value: "Stck" });
    expect(options.slice(1).map((option) => option.value)).toEqual([...ITEM_UNITS]);
  });
});
