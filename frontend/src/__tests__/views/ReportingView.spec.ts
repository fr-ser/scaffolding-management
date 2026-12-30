import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { beforeEach, expect, test, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import { getOpenInvoices, getOrderReport } from "@/backendClient";
import { PaymentStatus } from "@/global/types/appTypes";
import type { OpenInvoice } from "@/global/types/backendTypes";
import ReportingView from "@/views/ReportingView.vue";

vi.mock("@/backendClient");

const openInvoice: OpenInvoice = {
  invoice_id: 7,
  document_id: "2026-01-03",
  order_id: "A1",
  order_title: "New roof",
  client_company_name: "Building Company",
  client_first_name: "Ada",
  client_last_name: "Miller",
  status: PaymentStatus.reminded,
  invoice_date: "2026-01-01",
  payment_target: "2026-01-08",
  days_overdue: 12,
  gross_amount: 1234.5,
};

beforeEach(() => {
  vi.mocked(getOrderReport).mockResolvedValue({ data: [], totalCount: 0 });
});

async function openReports(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/overview", component: ReportingView },
      { path: "/orders/:id/edit", component: { render: () => null } },
    ],
  });
  await router.push(path);
  const wrapper = mount(ReportingView, { global: { plugins: [PrimeVue, router] } });
  await flushPromises();
  return { router, wrapper };
}

test("lists the open invoices with their number, client, amount and days overdue", async () => {
  vi.mocked(getOpenInvoices).mockResolvedValue({
    data: [
      openInvoice,
      { ...openInvoice, invoice_id: 8, days_overdue: 1, client_company_name: null },
      { ...openInvoice, invoice_id: 9, days_overdue: 0, document_id: null },
      { ...openInvoice, invoice_id: 10, days_overdue: -3 },
    ],
    totalCount: 5,
  });
  const { wrapper } = await openReports("/overview?report=openInvoices");

  const rows = wrapper.findAll('[data-testid="open-invoice"]');
  expect(rows.map((row) => row.findAll("span").map((cell) => cell.text()))).toEqual([
    ["2026-01-03", "Building Company", "1.234,50 €", "12 Tage überfällig"],
    ["2026-01-03", "Ada Miller", "1.234,50 €", "1 Tag überfällig"],
    ["Ohne Dokument", "Building Company", "1.234,50 €", "Heute fällig"],
    ["2026-01-03", "Building Company", "1.234,50 €", "Fällig am 08.01.2026"],
  ]);
  expect(rows[0].attributes("href")).toBe("/orders/A1/edit?kind=Rechnung&subOrderId=7");
  expect(wrapper.text()).toContain("Weitere Rechnungen laden");
});

test("says that there are no open invoices", async () => {
  vi.mocked(getOpenInvoices).mockResolvedValue({ data: [], totalCount: 0 });
  const { wrapper } = await openReports("/overview?report=openInvoices");

  expect(wrapper.text()).toContain("Es gibt keine offenen Rechnungen.");
});

test("keeps the chosen report in the URL", async () => {
  const { router, wrapper } = await openReports("/overview");
  expect(getOrderReport).toHaveBeenLastCalledWith("overdueOrders", { take: 20 });

  await wrapper.get("input#preparedOrders").setValue();
  await flushPromises();

  expect(router.currentRoute.value.fullPath).toBe("/overview?report=preparedOrders");
  expect(getOrderReport).toHaveBeenLastCalledWith("preparedOrders", { take: 20 });
});
