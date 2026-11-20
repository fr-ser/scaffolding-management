import { mount } from "@vue/test-utils";
import { expect, test } from "vitest";

import DocumentArticleTable from "@/components/documents/DocumentArticleTable.vue";
import { ArticleKind, DocumentKind } from "@/global/types/appTypes";
import type { InvoiceDocument } from "@/global/types/entities";

test("displays invoice line and totals using the service-date VAT rate and shared rounding", () => {
  const document: InvoiceDocument = {
    id: "invoice-1",
    created_at: 0,
    updated_at: 0,
    creation_date: "2020-07-02",
    client_id: "client-1",
    client_country: "DE",
    client_reverse_vat: false,
    order_id: "order-1",
    order_title: "Project",
    invoice_id: 1,
    invoice_date: "2020-07-02",
    service_dates: ["2020-07-01"],
    payment_target: "2020-07-10",
    can_have_cash_discount: false,
    discount_duration: 0,
    discount_percentage: 0,
    items: [
      {
        id: 1,
        invoice_document_id: "invoice-1",
        kind: ArticleKind.item,
        title: "Work",
        description: "",
        amount: 1,
        unit: "m²",
        price: 1.005,
      },
    ],
  };
  const wrapper = mount(DocumentArticleTable, {
    props: { document, kind: DocumentKind.invoice },
  });
  const line = wrapper.findAll("tbody tr")[0].text();
  const totals = wrapper.findAll(".sum-table tr")[1].text();
  expect(line).toContain("16 %");
  expect(line).toContain("1,01");
  expect(totals).toContain("1,01 €");
  expect(totals).toContain("0,16 €");
  expect(totals).toContain("1,17 €");
});

test.each([DocumentKind.offer, DocumentKind.creditNote] as const)(
  "uses shared rounding for %s document lines and totals",
  (kind) => {
    const base = {
      id: "document-1",
      created_at: 0,
      updated_at: 0,
      creation_date: "2026-01-01",
      client_id: "client-1",
      client_country: "DE",
      client_reverse_vat: false,
      order_id: "order-1",
      order_title: "Project",
    };
    const item = {
      id: 1,
      kind: ArticleKind.item,
      title: "Work",
      description: "",
      amount: 1,
      unit: "m",
      price: 0.045,
    };
    const document =
      kind === DocumentKind.offer
        ? {
            ...base,
            offer_id: 1,
            offered_at: "2026-01-01",
            offer_valid_until: "2026-02-01",
            items: [{ ...item, offer_document_id: base.id }],
          }
        : {
            ...base,
            credit_note_id: 1,
            credit_date: "2026-01-01",
            items: [{ ...item, credit_note_document_id: base.id }],
          };
    const wrapper = mount(DocumentArticleTable, { props: { document, kind } });
    const line = wrapper.find(".item-table tbody tr").findAll("td");
    const totals = wrapper.findAll(".sum-table tr")[1].findAll("td");
    expect(line[4].text()).toBe("0,05");
    expect(line[6].text()).toBe("0,01");
    expect(line[7].text()).toBe("0,06");
    expect(totals.map((cell) => cell.text())).toEqual(["0,05 €", "0,01 €", "0,06 €"]);
  },
);
