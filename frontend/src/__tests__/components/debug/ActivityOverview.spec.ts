import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDatabaseOverview, getLastPageLoads } from "@/backendClient";
import ActivityOverview from "@/components/debug/ActivityOverview.vue";
import type { LastPageLoadEntry } from "@/global/types/backendTypes";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  getDatabaseOverview: vi.fn(),
  getLastPageLoads: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 16, 12, 0);

function mountComponent() {
  return mount(ActivityOverview, { global: { plugins: [PrimeVue] } });
}

function tableRows(wrapper: ReturnType<typeof mountComponent>, testId: string) {
  return wrapper
    .get(`[data-testid="${testId}"]`)
    .findAll("tbody tr")
    .map((row) => row.findAll("td").map((cell) => cell.text()));
}

const iPhone: LastPageLoadEntry = {
  user_name: "employee",
  created_at: (NOW - 100 * 86400_000) / 1000,
  // ten minutes ago
  updated_at: (NOW - 10 * 60_000) / 1000,
  device_type: "mobile",
  os: "iOS 26.0",
  browser: "Safari 26.0",
  screen_width: 375,
  screen_height: 667,
  window_width: 375,
  window_height: 548,
  pixel_ratio: 2,
  touch_points: 5,
  user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)",
  last_assistant_use: null,
};

describe("ActivityOverview", () => {
  beforeEach(() => {
    // only the clock: the promises of the requests must still resolve
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.mocked(getDatabaseOverview).mockResolvedValue([
      { table: "order", count: 5, last_updated_at: (NOW - 30 * 60_000) / 1000 },
      { table: "article", count: 0, last_updated_at: null },
      { table: "client", count: 1234, last_updated_at: (NOW - 10 * 60_000) / 1000 },
      { table: "new_table", count: 1, last_updated_at: (NOW - 2 * 3600_000) / 1000 },
    ]);
    vi.mocked(getLastPageLoads).mockResolvedValue([
      iPhone,
      {
        ...iPhone,
        user_name: "admin",
        // three days ago
        updated_at: (NOW - 72 * 3600_000) / 1000,
        device_type: null,
        os: null,
        browser: null,
        screen_width: 1920,
        screen_height: 1080,
        window_width: 1903,
        window_height: 959,
        pixel_ratio: 1.100000023841858,
        touch_points: 0,
        user_agent: null,
        // two hours ago
        last_assistant_use: { client_name: "Claude", last_use: (NOW - 2 * 3600_000) / 1000 },
      },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the latest page load and assistant use of each user in German time", async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(getLastPageLoads).toHaveBeenCalledTimes(1);
    const users = wrapper.get('[data-testid="user-activity"]');
    expect(users.findAll("th").map((cell) => cell.text())).toEqual([
      "Benutzer",
      "Letzter Seitenaufruf",
      "Letzte KI-Nutzung",
      "Gerät",
      "Fenster",
      "Bildschirm",
    ]);
    expect(tableRows(wrapper, "user-activity")).toEqual([
      [
        "employee",
        "16.12.2026, 12:50 (vor 10 Minuten)",
        "Letzte KI-Nutzung: –",
        "Handy, iOS 26.0, Safari 26.0",
        "Fenster: 375×548",
        "Bildschirm: 375×667, 2x",
      ],
      // what the user agent did not tell is left out
      [
        "admin",
        "13.12.2026, 13:00 (vor 3 Tagen)",
        "Letzte KI-Nutzung: 16.12.2026, 11:00 (vor 2 Stunden), Claude",
        "Unbekannt",
        "Fenster: 1903×959",
        "Bildschirm: 1920×1080, 1,1x",
      ],
    ]);
    // the full user agent is in the tooltip of the device
    expect(users.get("tbody tr .device").attributes("title")).toBe(iPhone.user_agent);
  });

  it("says when no user has opened the app yet", async () => {
    vi.mocked(getLastPageLoads).mockResolvedValue([]);
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.get('[data-testid="user-activity-empty"]').text()).toBe(
      "Noch kein Benutzer hat die App geöffnet.",
    );
    expect(wrapper.find('[data-testid="user-activity"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="database-activity"]').exists()).toBe(true);
  });

  it("loads the overview and shows the latest change in German time", async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(getDatabaseOverview).toHaveBeenCalledTimes(1);
    const database = wrapper.get('[data-testid="database-activity"]');
    expect(database.findAll("th").map((cell) => cell.text())).toEqual([
      "Daten",
      "Tabelle",
      "Anzahl",
      "Zuletzt geändert",
    ]);
    expect(tableRows(wrapper, "database-activity")).toEqual([
      // the most recently changed first, empty tables last
      ["Kunden", "client", "1.234", "Zuletzt geändert: 16.12.2026, 12:50 (vor 10 Minuten)"],
      ["Aufträge", "order", "5", "Zuletzt geändert: 16.12.2026, 12:30 (vor 30 Minuten)"],
      // a table without a label is named by its table name
      ["new_table", "new_table", "1", "Zuletzt geändert: 16.12.2026, 11:00 (vor 2 Stunden)"],
      ["Artikel", "article", "0", "Zuletzt geändert: –"],
    ]);
  });

  it("reloads the overview", async () => {
    const wrapper = mountComponent();
    await flushPromises();
    vi.mocked(getDatabaseOverview).mockResolvedValue([
      { table: "client", count: 1235, last_updated_at: NOW / 1000 },
    ]);
    vi.mocked(getLastPageLoads).mockResolvedValue([{ ...iPhone, updated_at: NOW / 1000 }]);

    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(getDatabaseOverview).toHaveBeenCalledTimes(2);
    expect(getLastPageLoads).toHaveBeenCalledTimes(2);
    expect(tableRows(wrapper, "user-activity")[0][1]).toBe("16.12.2026, 13:00 (gerade eben)");
    expect(tableRows(wrapper, "database-activity")).toEqual([
      ["Kunden", "client", "1.235", "Zuletzt geändert: 16.12.2026, 13:00 (gerade eben)"],
    ]);
  });

  it("shows the error message of the backend", async () => {
    const response = {
      status: 403,
      statusText: "Forbidden",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "WRONG_ROLE", detail: "Missing permission" } },
    };
    vi.mocked(getDatabaseOverview).mockRejectedValue(
      new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, response),
    );
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.get('[data-testid="activity-error"]').text()).toBe("Missing permission");
    expect(wrapper.find('[data-testid="database-activity"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="user-activity"]').exists()).toBe(false);
  });
});
