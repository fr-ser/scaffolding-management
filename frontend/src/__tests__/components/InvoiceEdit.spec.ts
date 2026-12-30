import { shallowMount } from "@vue/test-utils";
import { expect, test, vi } from "vitest";

import { buttonStub, clickButton, getInvoiceMock, getOrderMock } from "@/__tests__/helpers/mocks";
import { createInvoice, isAppErrorCode, updateInvoice } from "@/backendClient";
import InvoiceEdit from "@/components/orders/InvoiceEdit.vue";
import { confirmLeavingPage } from "@/composables/useUnsavedChanges";
import { PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type { Invoice, Order } from "@/global/types/entities";

const showNotification = vi.hoisted(() => vi.fn());
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));
vi.mock("@/composables/useConfirmations", () => ({
  default: () => ({ showConfirmation: vi.fn() }),
}));
vi.mock("@/composables/useOrderLogic", () => ({
  useInvoiceValidation: () => ({ validateAndCleanPayload: (data: unknown) => data }),
}));

async function saveInvoice(order: Order, existingInvoice?: Invoice) {
  const wrapper = shallowMount(InvoiceEdit, {
    props: { order, existingInvoice },
    global: { stubs: { Button: buttonStub, SubOrderToolbar: false } },
  });
  await clickButton(wrapper, "Rechnung speichern");
  return wrapper;
}

test.each([
  [false, ErrorCode.INVALID_INVOICE],
  [true, ErrorCode.INVALID_INVOICE],
  [false, ErrorCode.INVALID_DATE],
  [true, ErrorCode.INVALID_DATE],
])(
  "shows a validation error when saving an invoice (editing: %s, error: %s)",
  async (editing, errorCode) => {
    const order = getOrderMock();
    const error = new Error("invalid invoice");
    vi.mocked(isAppErrorCode).mockImplementation(
      (value, code) => value === error && code === errorCode,
    );
    vi.mocked(editing ? updateInvoice : createInvoice).mockRejectedValueOnce(error);

    const wrapper = await saveInvoice(order, editing ? getInvoiceMock(order) : undefined);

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
  const invoice = getInvoiceMock(order, {
    service_dates: ["2020-12-31"],
    invoice_date: "2021-01-02",
    payment_target: "2021-01-15",
  });
  vi.mocked(updateInvoice).mockResolvedValueOnce(invoice);

  await saveInvoice(order, invoice);

  expect(updateInvoice).toHaveBeenCalledWith(
    invoice.id,
    expect.objectContaining({ service_dates: ["2020-12-31"] }),
  );
});

/** Opens an open invoice whose status the server then changes, e.g. as an overdue notice was issued. */
async function openRemindedInvoice(statusInForm?: PaymentStatus) {
  const order = getOrderMock();
  const invoice = getInvoiceMock(order, { status: PaymentStatus.open });
  vi.mocked(updateInvoice).mockResolvedValue(invoice);
  const wrapper = shallowMount(InvoiceEdit, {
    props: { order, existingInvoice: invoice },
    global: { stubs: { Button: buttonStub, SubOrderToolbar: false } },
  });
  if (statusInForm) {
    await wrapper.getComponent({ name: "Select" }).vm.$emit("update:modelValue", statusInForm);
  }
  await wrapper.setProps({ existingInvoice: { ...invoice, status: PaymentStatus.reminded } });
  return wrapper;
}

test("saves the status that the server set in the meantime", async () => {
  const wrapper = await openRemindedInvoice();
  // the user changed nothing, so there is nothing to ask
  await expect(confirmLeavingPage()).resolves.toBe(true);

  await clickButton(wrapper, "Rechnung speichern");

  expect(updateInvoice).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ status: PaymentStatus.reminded }),
  );
  wrapper.unmount();
});

test("keeps the status that the user chose when the server changes it", async () => {
  const wrapper = await openRemindedInvoice(PaymentStatus.paid);

  await clickButton(wrapper, "Rechnung speichern");

  expect(updateInvoice).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ status: PaymentStatus.paid }),
  );
  wrapper.unmount();
});
