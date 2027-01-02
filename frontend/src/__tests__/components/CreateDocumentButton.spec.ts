import { mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { describe, expect, it } from "vitest";

import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import { DocumentKind } from "@/global/types/appTypes";

describe("CreateDocumentButton", () => {
  // only an offer can have several documents
  it.each([
    {
      kind: DocumentKind.invoice,
      disabled: true,
      tooltip: "Für diese Rechnung existiert bereits ein Dokument.",
    },
    {
      kind: DocumentKind.overdueNotice,
      disabled: true,
      tooltip: "Für diese Mahnung existiert bereits ein Dokument.",
    },
    {
      kind: DocumentKind.creditNote,
      disabled: true,
      tooltip: "Für diese Gutschrift existiert bereits ein Dokument.",
    },
    { kind: DocumentKind.offer, disabled: false, tooltip: undefined },
  ])("$kind with an existing document: disabled $disabled", ({ kind, disabled, tooltip }) => {
    const wrapper = mount(CreateDocumentButton, {
      props: { id: 1, kind, hasExistingDocument: true },
      global: {
        plugins: [PrimeVue],
        stubs: ["router-link"],
        directives: {
          tooltip(element, binding: { value?: string }) {
            if (binding.value) element.setAttribute("data-tooltip", binding.value);
          },
        },
      },
    });

    const button = wrapper.get('[data-testid="create-document-button"]');
    expect(button.text()).toBe("Dokument Erstellen");
    expect(button.element.hasAttribute("disabled")).toBe(disabled);
    expect(
      wrapper.get('[data-testid="create-document-tooltip-wrapper"]').attributes("data-tooltip"),
    ).toBe(tooltip);
  });
});
