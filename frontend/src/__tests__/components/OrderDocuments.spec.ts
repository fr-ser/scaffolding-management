import { RouterLinkStub, shallowMount } from "@vue/test-utils";
import { expect, test, vi } from "vitest";

import { buttonStub, clickButton } from "@/__tests__/helpers/mocks";
import { getDocumentsByOrder } from "@/backendClient";
import OrderDocuments from "@/components/orders/OrderDocuments.vue";
import { DocumentKind } from "@/global/types/appTypes";
import type {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/global/types/entities";
import { getDocumentViewPath } from "@/helpers/routes";

vi.mock("@/backendClient");

test("links every kind of document to its own document page", async () => {
  vi.mocked(getDocumentsByOrder).mockResolvedValue([
    { id: "A2026-01-01", offer_id: 1 } as OfferDocument,
    { id: "2026-01-01", invoice_id: 1 } as InvoiceDocument,
    { id: "G2026-01-01", credit_note_id: 1 } as CreditNoteDocument,
    { id: "M2026-01-01", overdue_notice_id: 1 } as OverdueNoticeDocument,
  ]);
  const wrapper = shallowMount(OrderDocuments, {
    props: { id: "A1" },
    global: {
      stubs: {
        Button: buttonStub,
        Dialog: { template: "<div><slot /></div>" },
        RouterLink: RouterLinkStub,
      },
    },
  });

  await clickButton(wrapper, "Alle Auftragsdokumente anzeigen");

  const links = wrapper.findAllComponents(RouterLinkStub);
  expect(links.map((link) => [link.text(), link.props("to")])).toEqual([
    ["A2026-01-01", getDocumentViewPath(DocumentKind.offer, "A2026-01-01")],
    ["2026-01-01", getDocumentViewPath(DocumentKind.invoice, "2026-01-01")],
    ["G2026-01-01", getDocumentViewPath(DocumentKind.creditNote, "G2026-01-01")],
    ["M2026-01-01", getDocumentViewPath(DocumentKind.overdueNotice, "M2026-01-01")],
  ]);
});
