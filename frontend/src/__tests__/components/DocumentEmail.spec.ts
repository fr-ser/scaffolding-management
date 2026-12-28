import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { describe, expect, it, vi } from "vitest";

import { clickButton } from "@/__tests__/helpers/mocks";
import { sendDocumentAsEmail } from "@/backendClient";
import DocumentEmail from "@/components/documents/DocumentEmail.vue";
import { DocumentKind } from "@/global/types/appTypes";
import type { InvoiceDocument } from "@/global/types/entities";

vi.mock("@/backendClient", () => ({ sendDocumentAsEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/composables/useConfirmations", () => ({
  default: () => ({ showConfirmation: vi.fn().mockResolvedValue(true) }),
}));
const { showNotification } = vi.hoisted(() => ({ showNotification: vi.fn() }));
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification }),
}));

const document: InvoiceDocument = {
  id: "invoice-1",
  created_at: 0,
  updated_at: 0,
  creation_date: "2026-11-17",
  client_id: "client-1",
  client_email: "client@example.com",
  client_country: "DE",
  client_reverse_vat: false,
  order_id: "order-1",
  order_title: "Test project",
  invoice_id: 1,
  items: [],
  invoice_date: "2026-11-17",
  service_dates: [],
  payment_target: "2026-12-01",
  can_have_cash_discount: false,
  discount_duration: 0,
  discount_percentage: 0,
};

function mountEmail() {
  return mount(DocumentEmail, {
    props: { kind: DocumentKind.invoice, document },
    global: {
      plugins: [PrimeVue],
      stubs: {
        Dialog: { template: "<div><slot /></div>" },
        FileUpload: true,
        Textarea: {
          props: ["modelValue"],
          emits: ["update:modelValue"],
          template: `<textarea :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`,
        },
      },
    },
  });
}

describe("DocumentEmail", () => {
  it("sends the edited message", async () => {
    const wrapper = mountEmail();
    await wrapper.get("textarea").setValue("Edited message");
    await clickButton(wrapper, "Senden");

    expect(sendDocumentAsEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: DocumentKind.invoice,
        message: "Edited message",
        attachmentName: "Rechnung_invoice-1_ZUGFeRD.pdf",
      }),
      [],
    );
  });

  it("names an empty field instead of sending the e-mail", async () => {
    const wrapper = mountEmail();
    await wrapper.get("textarea").setValue("   ");
    await clickButton(wrapper, "Senden");

    expect(showNotification).toHaveBeenCalledWith("Bitte geben Sie eine Nachricht an.", "error");
    expect(sendDocumentAsEmail).not.toHaveBeenCalled();
  });

  it("sends the e-mail only once while it is being sent", async () => {
    vi.mocked(sendDocumentAsEmail).mockReturnValueOnce(new Promise(() => {}));
    const wrapper = mountEmail();
    const sendButton = wrapper.findAll("button").find((button) => button.text() === "Senden");

    void sendButton?.trigger("click");
    void sendButton?.trigger("click");
    await flushPromises();

    expect(sendDocumentAsEmail).toHaveBeenCalledTimes(1);
    expect(sendButton?.attributes("disabled")).toBeDefined();
  });
});
