import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDatabaseOverview } from "@/backendClient";
import DatabaseOverview from "@/components/debug/DatabaseOverview.vue";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  getDatabaseOverview: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 16, 12, 0);

function mountComponent() {
  return mount(DatabaseOverview, { global: { plugins: [PrimeVue] } });
}

function tableRows(wrapper: ReturnType<typeof mountComponent>) {
  return wrapper.findAll("tbody tr").map((row) => row.findAll("td").map((cell) => cell.text()));
}

describe("DatabaseOverview", () => {
  beforeEach(() => {
    // only the clock: the promises of the requests must still resolve
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.mocked(getDatabaseOverview).mockResolvedValue([
      // two days and one hour ago
      { table: "client", count: 1234, last_created_at: (NOW - 49 * 3600_000) / 1000 },
      { table: "article", count: 0, last_created_at: null },
      { table: "order", count: 5, last_created_at: (NOW - 30 * 60_000) / 1000 },
      { table: "new_table", count: 1, last_created_at: (NOW - 3 * 3600_000) / 1000 },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads the overview and shows when the newest row was created in German time", async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(getDatabaseOverview).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll("th").map((cell) => cell.text())).toEqual([
      "Daten",
      "Tabelle",
      "Anzahl",
      "Zuletzt erstellt",
    ]);
    expect(tableRows(wrapper)).toEqual([
      // the most recently created first, empty tables last
      ["Aufträge", "order", "5", "Zuletzt erstellt: 16.12.2026, 12:30 (vor 30 Minuten)"],
      // a table without a label is named by its table name
      ["new_table", "new_table", "1", "Zuletzt erstellt: 16.12.2026, 10:00 (vor 3 Stunden)"],
      ["Kunden", "client", "1.234", "Zuletzt erstellt: 14.12.2026, 12:00 (vor 2 Tagen)"],
      ["Artikel", "article", "0", "Zuletzt erstellt: –"],
    ]);
  });

  it("reloads the overview", async () => {
    const wrapper = mountComponent();
    await flushPromises();
    vi.mocked(getDatabaseOverview).mockResolvedValue([
      { table: "client", count: 1235, last_created_at: NOW / 1000 },
    ]);

    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(getDatabaseOverview).toHaveBeenCalledTimes(2);
    expect(tableRows(wrapper)).toEqual([
      ["Kunden", "client", "1.235", "Zuletzt erstellt: 16.12.2026, 13:00 (gerade eben)"],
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

    expect(wrapper.get('[data-testid="database-overview-error"]').text()).toBe(
      "Missing permission",
    );
    expect(wrapper.find('[data-testid="database-overview"]').exists()).toBe(false);
  });
});
