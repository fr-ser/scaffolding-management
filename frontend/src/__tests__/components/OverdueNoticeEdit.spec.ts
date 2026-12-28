import { shallowMount } from "@vue/test-utils";
import { beforeEach, expect, test, vi } from "vitest";

import {
  buttonStub,
  clickButton,
  getOrderMock,
  getOverdueNoticeMock,
} from "@/__tests__/helpers/mocks";
import { createOverdueNotice, isAppErrorCode, updateOverdueNotice } from "@/backendClient";
import OverdueNoticeEdit from "@/components/orders/OverdueNoticeEdit.vue";
import { OverdueNoticePaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";

const showNotification = vi.hoisted(() => vi.fn());
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));
vi.mock("@/composables/useConfirmations", () => ({
  default: () => ({ showConfirmation: vi.fn() }),
}));
vi.mock("@/composables/useOrderLogic", () => ({
  useOverdueNoticeValidation: () => ({
    validateAndCleanPayload: (data: unknown) => data,
  }),
}));

const invoiceNotFoundError = new Error("invoice not found");

beforeEach(() => {
  vi.mocked(isAppErrorCode).mockImplementation(
    (value, code) =>
      value === invoiceNotFoundError && code === ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND,
  );
});

/** Saves a new or an existing overdue notice, whose request fails with the given error. */
async function saveWithError(editing: boolean, error: Error) {
  vi.mocked(editing ? updateOverdueNotice : createOverdueNotice).mockRejectedValueOnce(error);
  const order = getOrderMock();
  const wrapper = shallowMount(OverdueNoticeEdit, {
    props: {
      order,
      existingOverdueNotice: editing
        ? getOverdueNoticeMock(order, { payment_target: "2026-01-08" })
        : undefined,
    },
    global: { stubs: { Button: buttonStub, SubOrderToolbar: false } },
  });
  await clickButton(wrapper, "Mahnung speichern");
  return wrapper;
}

test.each([false, true])(
  "shows an error when an invoice belongs to another order (editing: %s)",
  async (editing) => {
    const wrapper = await saveWithError(editing, invoiceNotFoundError);

    expect(showNotification).toHaveBeenCalledWith(
      "Mindestens eine der zugehörigen Rechnungen gehört nicht zu diesem Auftrag. Bitte passen Sie die zugehörigen Rechnungen an.",
      "error",
    );
    expect(wrapper.emitted("saved")).toBeUndefined();
  },
);

test.each([false, true])(
  "shows a generic error for other failures (editing: %s)",
  async (editing) => {
    const wrapper = await saveWithError(editing, new Error("network error"));

    expect(showNotification).toHaveBeenCalledWith(
      "Die Mahnung konnte nicht gespeichert werden.",
      "error",
    );
    expect(wrapper.emitted("saved")).toBeUndefined();
  },
);

test("offers the payment states of overdue notices", () => {
  const order = getOrderMock();
  const wrapper = shallowMount(OverdueNoticeEdit, {
    props: { order },
    global: { stubs: { Button: buttonStub, SubOrderToolbar: false } },
  });

  const paymentStatusSelect = wrapper
    .findAllComponents({ name: "Select" })
    .find((select) => select.attributes("id")?.endsWith("-payment-status"));
  const options = paymentStatusSelect?.props("options") as { value: string }[];
  expect(options.map((option) => option.value)).toEqual(Object.values(OverdueNoticePaymentStatus));
});
