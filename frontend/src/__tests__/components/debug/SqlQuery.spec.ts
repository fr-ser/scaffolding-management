import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { runSqlQuery } from "@/backendClient";
import SqlQuery from "@/components/debug/SqlQuery.vue";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  runSqlQuery: vi.fn(),
}));

function mountComponent() {
  return mount(SqlQuery, { global: { plugins: [PrimeVue] } });
}

async function run(wrapper: ReturnType<typeof mountComponent>) {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

function runButton(wrapper: ReturnType<typeof mountComponent>) {
  return wrapper.get('button[type="submit"]');
}

describe("SqlQuery", () => {
  beforeEach(() => {
    vi.mocked(runSqlQuery).mockResolvedValue({
      columns: ["id", "name"],
      rows: [
        [1, "first"],
        [2, null],
      ],
      truncated: false,
    });
  });

  it("is prefilled with a query that lists the tables", () => {
    const wrapper = mountComponent();
    expect(wrapper.get("label").text()).toBe("SQL (nur lesend)");
    expect((wrapper.get("#sql-query").element as HTMLTextAreaElement).value).toBe(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    expect(runSqlQuery).not.toHaveBeenCalled();
  });

  it("shows the result in a table with NULL for missing values", async () => {
    const wrapper = mountComponent();
    await wrapper.get("#sql-query").setValue("SELECT id, name FROM client");
    await run(wrapper);

    expect(runSqlQuery).toHaveBeenCalledWith("SELECT id, name FROM client");
    expect(wrapper.findAll("th").map((cell) => cell.text())).toEqual(["id", "name"]);
    const rows = wrapper.findAll("tbody tr").map((row) => row.findAll("td").map((c) => c.text()));
    expect(rows).toEqual([
      ["1", "first"],
      ["2", "NULL"],
    ]);
    expect(wrapper.get("tbody tr:nth-child(2) td:nth-child(2) span").classes()).toContain(
      "text-gray-400",
    );
    expect(wrapper.get('[data-testid="sql-row-count"]').text()).toBe("2 Zeilen");
  });

  it("runs with Ctrl+Enter and Cmd+Enter", async () => {
    const wrapper = mountComponent();
    await wrapper.get("#sql-query").trigger("keydown", { key: "Enter", ctrlKey: true });
    await flushPromises();
    expect(runSqlQuery).toHaveBeenCalledTimes(1);

    await wrapper.get("#sql-query").trigger("keydown", { key: "Enter", metaKey: true });
    await flushPromises();
    expect(runSqlQuery).toHaveBeenCalledTimes(2);

    await wrapper.get("#sql-query").trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(runSqlQuery).toHaveBeenCalledTimes(2);
  });

  it("names a single row and notes a truncated result", async () => {
    vi.mocked(runSqlQuery).mockResolvedValue({ columns: ["n"], rows: [[1]], truncated: true });
    const wrapper = mountComponent();
    await run(wrapper);
    expect(wrapper.get('[data-testid="sql-row-count"]').text()).toBe(
      "1 Zeile (gekürzt, es gibt weitere Zeilen)",
    );
  });

  it("shows the error message of the backend", async () => {
    const response = {
      status: 400,
      statusText: "Bad Request",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "INVALID_SQL", detail: "no such table: missing" } },
    };
    vi.mocked(runSqlQuery).mockRejectedValue(
      new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, response),
    );
    const wrapper = mountComponent();
    await run(wrapper);
    expect(wrapper.get('[data-testid="sql-error"]').text()).toBe("no such table: missing");
    expect(wrapper.find('[data-testid="sql-result"]').exists()).toBe(false);
  });

  it("cannot run an empty query", async () => {
    const wrapper = mountComponent();
    await wrapper.get("#sql-query").setValue("  ");
    expect(runButton(wrapper).attributes("disabled")).toBeDefined();
    await run(wrapper);
    await wrapper.get("#sql-query").trigger("keydown", { key: "Enter", ctrlKey: true });
    expect(runSqlQuery).not.toHaveBeenCalled();

    await wrapper.get("#sql-query").setValue("SELECT 1");
    expect(runButton(wrapper).attributes("disabled")).toBeUndefined();
  });
});
