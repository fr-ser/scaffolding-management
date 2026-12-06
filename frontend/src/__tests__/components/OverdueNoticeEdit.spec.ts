import { flushPromises, shallowMount } from "@vue/test-utils";
import { beforeEach, expect, test, vi } from "vitest";

import { getOrderMock } from "@/__tests__/helpers/mocks";
import { createOverdueNotice, isAppErrorCode, updateOverdueNotice } from "@/backendClient";
import OverdueNoticeEdit from "@/components/orders/OverdueNoticeEdit.vue";
import { OverdueNoticeLevel, OverdueNoticePaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type { OverdueNotice } from "@/global/types/entities";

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
  showNotification.mockClear();
  vi.mocked(isAppErrorCode).mockImplementation(
    (value, code) =>
      value === invoiceNotFoundError && code === ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND,
  );
});

async function clickSave(editing: boolean) {
  const order = getOrderMock();
  const overdueNotice: OverdueNotice = {
    id: 1,
    order_id: order.id,
    order,
    invoice_documents: [],
    description: "",
    notice_date: "2026-01-01",
    payments_until: "2026-01-01",
    payment_target: "2026-01-08",
    notice_level: OverdueNoticeLevel.first,
    payment_status: OverdueNoticePaymentStatus.initial,
    notice_costs: 0,
    default_interest: 0,
    created_at: 0,
    updated_at: 0,
  };
  const wrapper = shallowMount(OverdueNoticeEdit, {
    props: { order, existingOverdueNotice: editing ? overdueNotice : undefined },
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
  const button = wrapper.findAll("button").find((item) => item.text() === "Mahnung speichern");
  if (!button) throw new Error("Save button not found");
  await button.trigger("click");
  await flushPromises();
  return wrapper;
}

function rejectSave(editing: boolean, error: Error) {
  if (editing) vi.mocked(updateOverdueNotice).mockRejectedValueOnce(error);
  else vi.mocked(createOverdueNotice).mockRejectedValueOnce(error);
}

test.each([false, true])(
  "shows an error when an invoice belongs to another order (editing: %s)",
  async (editing) => {
    rejectSave(editing, invoiceNotFoundError);

    const wrapper = await clickSave(editing);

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
    rejectSave(editing, new Error("network error"));

    const wrapper = await clickSave(editing);

    expect(showNotification).toHaveBeenCalledWith(
      "Die Mahnung konnte nicht gespeichert werden.",
      "error",
    );
    expect(wrapper.emitted("saved")).toBeUndefined();
  },
);
