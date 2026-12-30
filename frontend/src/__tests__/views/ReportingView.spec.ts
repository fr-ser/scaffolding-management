import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { beforeEach, expect, test, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import { getOrderReport } from "@/backendClient";
import ReportingView from "@/views/ReportingView.vue";

vi.mock("@/backendClient");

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

test("keeps the chosen report in the URL", async () => {
  const { router, wrapper } = await openReports("/overview");
  expect(getOrderReport).toHaveBeenLastCalledWith("overdueOrders", { search: "", take: 20 });

  await wrapper.get("input#preparedOrders").setValue();
  await flushPromises();

  expect(router.currentRoute.value.fullPath).toBe("/overview?report=preparedOrders");
  expect(getOrderReport).toHaveBeenLastCalledWith("preparedOrders", { search: "", take: 20 });
});

test("keeps the search when another report is chosen", async () => {
  const { router, wrapper } = await openReports("/overview?search=miller");
  expect(getOrderReport).toHaveBeenLastCalledWith("overdueOrders", { search: "miller", take: 20 });

  await wrapper.get("input#preparedOrders").setValue();
  await flushPromises();

  expect(router.currentRoute.value.query).toEqual({ report: "preparedOrders", search: "miller" });
  expect(getOrderReport).toHaveBeenLastCalledWith("preparedOrders", { search: "miller", take: 20 });
});

test.each([
  [{ first_name: "Ada", last_name: "Miller", company_name: "Roofs Ltd" }, "Ada Miller - Roofs Ltd"],
  [{ first_name: null, last_name: null, company_name: "Roofs Ltd" }, "Kunde: Roofs Ltd"],
])("shows the name and company of the client %o", async (client, text) => {
  vi.mocked(getOrderReport).mockResolvedValue({
    data: [{ id: "A1", title: "Work", client }],
    totalCount: 1,
  } as never);
  const { wrapper } = await openReports("/overview");
  expect(wrapper.text()).toContain(text);
  expect(wrapper.text()).not.toContain("null");
});
