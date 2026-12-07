import { createTestingPinia } from "@pinia/testing";
import { flushPromises, shallowMount } from "@vue/test-utils";
import Checkbox from "primevue/checkbox";
import PrimeVue from "primevue/config";
import { describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { useRoute } from "vue-router";

import { getClientMock, getOrderMock } from "@/__tests__/helpers/mocks";
import { createClient, getClient, getOrders, isAppErrorCode, updateClient } from "@/backendClient";
import { ErrorCode } from "@/global/types/backendTypes";
import ClientView from "@/views/ClientView.vue";

const showNotification = vi.hoisted(() => vi.fn());
vi.mock("vue-router");
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));

const SelectStub = defineComponent({
  props: ["id", "modelValue", "options", "optionLabel", "optionValue"],
  template: "<div />",
});

describe("ClientView", () => {
  vi.mocked(useRoute).mockReturnValue({ params: { id: "1" } } as unknown as ReturnType<
    typeof useRoute
  >);
  vi.mocked(getClient).mockResolvedValue(getClientMock());
  vi.mocked(getOrders).mockResolvedValue({ data: [getOrderMock()], totalCount: 1 });

  it("associates the reverse-charge label with the checkbox input", async () => {
    const wrapper = shallowMount(ClientView, {
      global: {
        plugins: [createTestingPinia({ createSpy: vi.fn }), PrimeVue],
        stubs: {
          Card: { template: "<div><slot name='content' /></div>" },
          Checkbox,
          "router-link": true,
        },
      },
    });
    await flushPromises();
    const label = wrapper.get('label[for="reverse-vat"]');
    const input = wrapper.get('input[type="checkbox"]');
    expect((label.element as HTMLLabelElement).control).toBe(input.element);
    await input.setValue(true);
    expect((input.element as HTMLInputElement).checked).toBe(true);
  });

  it("offers Germany and Austria as country choices with Germany selected by default", async () => {
    const wrapper = shallowMount(ClientView, {
      global: {
        plugins: [createTestingPinia({ createSpy: vi.fn }), PrimeVue],
        stubs: {
          Card: { template: "<div><slot name='content' /></div>" },
          Checkbox,
          Select: SelectStub,
          "router-link": true,
        },
      },
    });
    await flushPromises();

    const countrySelect = wrapper
      .findAllComponents(SelectStub)
      .find((select) => select.props("id") === "country");
    if (!countrySelect) throw new Error("Country select was not rendered");
    expect(countrySelect.props("options")).toEqual([
      { name: "Deutschland", code: "DE" },
      { name: "Österreich", code: "AT" },
    ]);
    expect(countrySelect.props("optionLabel")).toBe("name");
    expect(countrySelect.props("optionValue")).toBe("code");
    expect(countrySelect.props("modelValue")).toBe("DE");
  });

  it.each([false, true])(
    "shows the backend VAT ID error when saving (editing: %s)",
    async (editing) => {
      showNotification.mockClear();
      vi.mocked(useRoute).mockReturnValueOnce({ params: editing ? { id: "1" } : {} } as ReturnType<
        typeof useRoute
      >);
      const error = new Error("request rejected");
      vi.mocked(isAppErrorCode).mockImplementation(
        (value, code) => value === error && code === ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED,
      );
      if (editing) vi.mocked(updateClient).mockRejectedValueOnce(error);
      else vi.mocked(createClient).mockRejectedValueOnce(error);
      const wrapper = shallowMount(ClientView, {
        global: {
          plugins: [createTestingPinia({ createSpy: vi.fn }), PrimeVue],
          stubs: {
            Card: { template: "<div><slot name='content' /></div>" },
            Button: {
              props: ["label"],
              emits: ["click"],
              template: "<button @click=\"$emit('click')\">{{ label }}</button>",
            },
            InputText: {
              props: ["modelValue"],
              template:
                "<input :value='modelValue' @input=\"$emit('update:modelValue', $event.target.value)\" />",
            },
            "router-link": true,
          },
        },
      });
      await flushPromises();
      if (!editing) await wrapper.get("#first-name").setValue("Test");
      const saveButton = wrapper.findAll("button").find((button) => button.text() === "Speichern");
      if (!saveButton) throw new Error("Save button not found");
      await saveButton.trigger("click");
      await flushPromises();
      expect(showNotification).toHaveBeenCalledWith(
        "Für Reverse Charge ist eine Umsatzsteuer-ID erforderlich.",
        "error",
      );
    },
  );

  it("removes a cleared birthday", async () => {
    vi.mocked(getClient).mockResolvedValueOnce({ ...getClientMock(), birthday: "1990-05-01" });
    vi.mocked(updateClient).mockClear();
    const wrapper = shallowMount(ClientView, {
      global: {
        plugins: [createTestingPinia({ createSpy: vi.fn }), PrimeVue],
        stubs: {
          Card: { template: "<div><slot name='content' /></div>" },
          Button: {
            props: ["label"],
            emits: ["click"],
            template: "<button @click=\"$emit('click')\">{{ label }}</button>",
          },
          DatePicker: {
            props: ["modelValue"],
            emits: ["update:modelValue"],
            template: "<button @click=\"$emit('update:modelValue', null)\" />",
          },
          "router-link": true,
        },
      },
    });
    await flushPromises();

    await wrapper.get("button#birthday").trigger("click");
    const saveButton = wrapper.findAll("button").find((button) => button.text() === "Speichern");
    if (!saveButton) throw new Error("Save button not found");
    await saveButton.trigger("click");
    await flushPromises();

    expect(updateClient).toHaveBeenCalledWith("1", expect.objectContaining({ birthday: null }));
  });

  describe("get orders of client", () => {
    it("renders the button and opens the modal", async () => {
      // given
      const wrapper = shallowMount(ClientView, {
        global: {
          stubs: ["router-link"],
          plugins: [createTestingPinia({ createSpy: vi.fn })],
        },
      });
      expect(wrapper.findAll('[data-testid="client-order"]')).toHaveLength(0);

      // when
      wrapper.get('[data-testid="show-orders-button"]').trigger("click");
      await flushPromises();

      // then
      expect(wrapper.findAll('[data-testid="client-order"]')).toHaveLength(1);
      expect(wrapper.find('[data-testid="show-more-button"]').exists()).toBe(false);
    });

    it("deals with pagination", async () => {
      // given
      vi.mocked(getOrders).mockResolvedValue({ data: [getOrderMock()], totalCount: 2 });

      const wrapper = shallowMount(ClientView, {
        global: {
          stubs: ["router-link"],
          plugins: [createTestingPinia({ createSpy: vi.fn })],
        },
      });

      // when
      wrapper.get('[data-testid="show-orders-button"]').trigger("click");
      await flushPromises();

      // then
      wrapper.get('[data-testid="show-more-button"]');
      const initialPaginationCount = vi.mocked(getOrders).mock.calls[0][0]?.take as number;

      // given #2
      vi.mocked(getOrders).mockResolvedValue({
        data: [getOrderMock(), getOrderMock()],
        totalCount: 2,
      });

      // when #2
      wrapper.get('[data-testid="show-more-button"]').trigger("click");
      await flushPromises();

      // then #2
      expect(wrapper.findAll('[data-testid="client-order"]')).toHaveLength(2);
      expect(vi.mocked(getOrders).mock.calls[1][0]?.take).toBeGreaterThan(initialPaginationCount);
    });
  });
});
