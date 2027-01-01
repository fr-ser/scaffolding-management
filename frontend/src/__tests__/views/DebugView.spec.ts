import { createTestingPinia } from "@pinia/testing";
import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getAssistantConnections,
  getDatabaseOverview,
  getFail2banStatus,
  getLastPageLoads,
} from "@/backendClient";
import { UserPermissions } from "@/global/types/backendTypes";
import DebugView from "@/views/DebugView.vue";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  getAssistantConnections: vi.fn().mockResolvedValue({ mcpUrl: "", connections: [] }),
  getDatabaseOverview: vi.fn().mockResolvedValue([]),
  getFail2banStatus: vi.fn().mockResolvedValue({ state: "not_installed" }),
  getLastPageLoads: vi.fn().mockResolvedValue([]),
  getLogs: vi.fn(),
  runSqlQuery: vi.fn(),
}));

function mountView(permissions = Object.values(UserPermissions)) {
  return mount(DebugView, {
    global: {
      plugins: [
        PrimeVue,
        createTestingPinia({ createSpy: vi.fn, initialState: { user: { permissions } } }),
      ],
    },
  });
}

function tabLabels(wrapper: ReturnType<typeof mountView>) {
  return wrapper.findAll('[role="tab"]').map((tab) => tab.text());
}

function isVisible(element: Element) {
  return (element as HTMLElement).style.display !== "none";
}

describe("DebugView", () => {
  beforeEach(() => {
    // the tab list watches its size, which jsdom does not implement
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    // the tab list positions its ink bar in a timeout of 150 ms that unmounting does not cancel
    vi.useFakeTimers({ toFake: ["setTimeout"] });
  });

  afterEach(() => {
    // so that it does not run after the test environment is gone
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("shows the activity first and switches to the SQL tab", async () => {
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.get("h1").text()).toBe("Debug");
    expect(tabLabels(wrapper)).toEqual(["Aktivität", "Logs", "fail2ban", "SQL", "KI-Assistenten"]);
    const activity = wrapper.get('[data-testid="user-activity-empty"]').element;
    expect(isVisible(activity.closest('[role="tabpanel"]')!)).toBe(true);
    expect(isVisible(wrapper.get("#logs-grep").element.closest('[role="tabpanel"]')!)).toBe(false);
    expect(isVisible(wrapper.get("#sql-query").element.closest('[role="tabpanel"]')!)).toBe(false);

    await wrapper.findAll('[role="tab"]')[3].trigger("click");
    await flushPromises();
    expect(isVisible(activity.closest('[role="tabpanel"]')!)).toBe(false);
    expect(isVisible(wrapper.get("#sql-query").element.closest('[role="tabpanel"]')!)).toBe(true);
  });

  it("hides the SQL tab from users who may not query the database", () => {
    const wrapper = mountView(
      Object.values(UserPermissions).filter(
        (permission) => permission !== UserPermissions.DATABASE_QUERY,
      ),
    );
    expect(tabLabels(wrapper)).toEqual(["Aktivität", "Logs", "fail2ban", "KI-Assistenten"]);
    expect(wrapper.find("#sql-query").exists()).toBe(false);
  });

  it("hides the database tabs from users who may see nothing of it and shows the logs first", () => {
    const wrapper = mountView([UserPermissions.DEBUG_PAGE_VIEW, UserPermissions.LOGS_VIEW]);
    expect(tabLabels(wrapper)).toEqual(["Logs", "fail2ban"]);
    expect(isVisible(wrapper.get("#logs-grep").element.closest('[role="tabpanel"]')!)).toBe(true);
    expect(wrapper.find("#sql-query").exists()).toBe(false);
    expect(getDatabaseOverview).not.toHaveBeenCalled();
    expect(getLastPageLoads).not.toHaveBeenCalled();
    expect(getAssistantConnections).not.toHaveBeenCalled();
  });

  it("hides the fail2ban tab from users who may not view the logs", () => {
    const wrapper = mountView([UserPermissions.DEBUG_PAGE_VIEW]);
    expect(tabLabels(wrapper)).toEqual(["Logs"]);
    expect(getFail2banStatus).not.toHaveBeenCalled();
  });

  it("shows nothing but a note to users without the debug page", () => {
    // e.g. the diagnostics user, which may read the logs only through the API
    const wrapper = mountView(
      Object.values(UserPermissions).filter(
        (permission) => permission !== UserPermissions.DEBUG_PAGE_VIEW,
      ),
    );
    expect(wrapper.text()).toContain("nur für die Systemadministration");
    expect(tabLabels(wrapper)).toEqual([]);
    expect(wrapper.find("#logs-grep").exists()).toBe(false);
  });
});
