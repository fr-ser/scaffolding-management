import { mount } from "@vue/test-utils";
import { expect, test } from "vitest";

import DocumentInvoiceItemTable from "@/components/documents/DocumentInvoiceItemTable.vue";
import { OverdueNoticeLevel } from "@/global/types/appTypes";
import type { InvoiceDocument, OverdueNoticeDocument } from "@/global/types/entities";

test("displays the invoice date instead of the document creation date", () => {
  const base = {
    created_at: 0,
    updated_at: 0,
    creation_date: "2026-12-28",
    client_id: "client-1",
    client_country: "DE",
    client_reverse_vat: false,
    order_id: "order-1",
    order_title: "Project",
  };
  const invoice: InvoiceDocument = {
    ...base,
    id: "2026-11-01",
    invoice_id: 1,
    invoice_date: "2026-11-01",
    service_dates: ["2026-10-30"],
    payment_target: "2026-11-15",
    can_have_cash_discount: false,
    discount_duration: 0,
    discount_percentage: 0,
    items: [],
  };
  const document: OverdueNoticeDocument = {
    ...base,
    id: "M2026-12-01",
    overdue_notice_id: 1,
    notice_level: OverdueNoticeLevel.first,
    notice_date: "2026-12-28",
    payments_until: "2026-12-27",
    payment_target: "2027-01-10",
    notice_costs: 0,
    default_interest: 0,
    invoice_documents: [invoice],
  };

  const wrapper = mount(DocumentInvoiceItemTable, { props: { document } });

  const cells = wrapper.findAll(".item-table tbody td").map((cell) => cell.text());
  expect(cells.slice(0, 3)).toEqual(["2026-11-01", "01.11.2026", "15.11.2026"]);
});
