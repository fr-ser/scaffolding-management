import { flushPromises, shallowMount } from "@vue/test-utils";
import { expect, test, vi } from "vitest";

import { getOrderMock } from "@/__tests__/helpers/mocks";
import { createInvoice, isAppErrorCode, updateInvoice } from "@/backendClient";
import InvoiceEdit from "@/components/orders/InvoiceEdit.vue";
import { PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type { Invoice } from "@/global/types/entities";

const showNotification = vi.hoisted(() => vi.fn());
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));
vi.mock("@/composables/useConfirmations", () => ({
  default: () => ({ showConfirmation: vi.fn() }),
}));
vi.mock("@/composables/useOrderLogic", () => ({
  getAutomaticRentalNote: () => ({ kind: "Hinweis" }),
  useInvoiceValidation: () => ({ validateAndCleanPayload: (data: unknown) => data }),
}));

test.each([
  [false, ErrorCode.INVALID_INVOICE],
  [true, ErrorCode.INVALID_INVOICE],
  [false, ErrorCode.INVALID_DATE],
  [true, ErrorCode.INVALID_DATE],
])(
  "shows a validation error when saving an invoice (editing: %s, error: %s)",
  async (editing, errorCode) => {
    showNotification.mockClear();
    const order = getOrderMock();
    const invoice: Invoice = {
      id: 1,
      order_id: order.id,
      order,
      status: PaymentStatus.initial,
      service_dates: ["2026-01-01"],
      invoice_date: "2026-01-01",
      payment_target: "2026-01-15",
      description: "",
      items: [],
      created_at: 0,
      updated_at: 0,
    };
    const error = new Error("invalid invoice");
    vi.mocked(isAppErrorCode).mockImplementation(
      (value, code) => value === error && code === errorCode,
    );
    if (editing) vi.mocked(updateInvoice).mockRejectedValueOnce(error);
    else vi.mocked(createInvoice).mockRejectedValueOnce(error);
    const wrapper = shallowMount(InvoiceEdit, {
      props: { order, existingInvoice: editing ? invoice : undefined },
      global: {
        stubs: {
          Button: {
            props: ["label"],
            emits: ["click"],
            template: "<button @click=\"$emit('click')\">{{ label }}</button>",
          },
        },
      },
    });
    const button = wrapper.findAll("button").find((item) => item.text() === "Rechnung speichern");
    if (!button) throw new Error("Save button not found");
    await button.trigger("click");
    await flushPromises();
    expect(showNotification).toHaveBeenCalledWith(
      errorCode === ErrorCode.INVALID_DATE
        ? "Die Datumsangaben der Rechnung sind unvollständig oder ungültig. Bitte überprüfen Sie Rechnungsdatum, Zahlungsziel und Leistungsdaten."
        : "Die Rechnungsdaten sind unvollständig oder ungültig. Bitte überprüfen Sie die Rechnung und die Kundendaten.",
      "error",
    );
    expect(wrapper.emitted("saved")).toBeUndefined();
  },
);

test("preserves service calendar dates when saving an existing invoice", async () => {
  const order = getOrderMock();
  const invoice: Invoice = {
    id: 1,
    order_id: order.id,
    order,
    status: PaymentStatus.initial,
    service_dates: ["2020-12-31"],
    invoice_date: "2021-01-02",
    payment_target: "2021-01-15",
    description: "",
    items: [],
    created_at: 0,
    updated_at: 0,
  };
  vi.mocked(updateInvoice).mockResolvedValueOnce(invoice);
  const wrapper = shallowMount(InvoiceEdit, {
    props: { order, existingInvoice: invoice },
    global: {
      stubs: {
        Button: {
          props: ["label"],
          emits: ["click"],
          template: "<button @click=\"$emit('click')\">{{ label }}</button>",
        },
      },
    },
  });
  const button = wrapper.findAll("button").find((item) => item.text() === "Rechnung speichern");
  if (!button) throw new Error("Save button not found");
  await button.trigger("click");
  await flushPromises();
  expect(updateInvoice).toHaveBeenCalledWith(
    invoice.id,
    expect.objectContaining({ service_dates: ["2020-12-31"] }),
  );
});
