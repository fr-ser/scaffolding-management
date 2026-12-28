import { shallowMount } from "@vue/test-utils";
import { expect, test, vi } from "vitest";

import { buttonStub, clickButton, getOrderMock } from "@/__tests__/helpers/mocks";
import {
  createCreditNote,
  getDocumentsByOrder,
  isAppErrorCode,
  updateCreditNote,
} from "@/backendClient";
import CreditNoteEdit from "@/components/orders/CreditNoteEdit.vue";
import { PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type { CreditNote } from "@/global/types/entities";

const showNotification = vi.hoisted(() => vi.fn());
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));
vi.mock("@/composables/useConfirmations", () => ({
  default: () => ({ showConfirmation: vi.fn() }),
}));
vi.mock("@/composables/useOrderLogic", () => ({
  useCreditNoteValidation: () => ({
    validateAndCleanPayload: (data: unknown) => data,
  }),
}));

test.each([false, true])(
  "shows an error when the referenced invoices do not exist (editing: %s)",
  async (editing) => {
    vi.mocked(getDocumentsByOrder).mockResolvedValue([]);
    const order = getOrderMock();
    const creditNote: CreditNote = {
      id: 1,
      order_id: order.id,
      order,
      status: PaymentStatus.initial,
      credit_date: "2026-01-01",
      description: "",
      referenced_invoice_document_ids: ["R2026-01-01"],
      items: [],
      created_at: 0,
      updated_at: 0,
    };
    const error = new Error("invoice not found");
    vi.mocked(isAppErrorCode).mockImplementation(
      (value, code) => value === error && code === ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
    );
    vi.mocked(editing ? updateCreditNote : createCreditNote).mockRejectedValueOnce(error);
    const wrapper = shallowMount(CreditNoteEdit, {
      props: { order, existingCreditNote: editing ? creditNote : undefined },
      global: { stubs: { Button: buttonStub, SubOrderToolbar: false } },
    });

    await clickButton(wrapper, "Gutschrift speichern");

    expect(showNotification).toHaveBeenCalledWith(
      "Mindestens eine der zugehörigen Rechnungen dieser Gutschrift existiert nicht mehr. Bitte passen Sie die zugehörigen Rechnungen an.",
      "error",
    );
    expect(wrapper.emitted("saved")).toBeUndefined();
  },
);
