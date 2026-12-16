import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getLogs } from "@/backendClient";
import DebugLogs from "@/components/debug/DebugLogs.vue";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  getLogs: vi.fn(),
}));

function mountView() {
  return mount(DebugLogs, { global: { plugins: [PrimeVue] } });
}

async function search(wrapper: ReturnType<typeof mountView>) {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

describe("DebugLogs", () => {
  beforeEach(() => {
    vi.mocked(getLogs).mockResolvedValue("line 1\nline 2\n");
  });

  it("does not search while typing", async () => {
    const wrapper = mountView();
    await wrapper.get("#logs-grep").setValue("Error");
    await flushPromises();
    expect(getLogs).not.toHaveBeenCalled();
  });

  it("searches with the form values and shows the result with its line count", async () => {
    const wrapper = mountView();
    await wrapper.get("#logs-grep").setValue("Error|POST");
    await wrapper.get("#logs-exclude").setValue("health");
    await wrapper.get("#logs-context").setValue("2");
    await search(wrapper);

    expect(getLogs).toHaveBeenCalledWith({
      source: "app",
      level: undefined,
      grep: "Error|POST",
      exclude: "health",
      ignoreCase: true,
      context: 2,
      tail: 500,
    });
    expect(wrapper.get('[data-testid="logs-output"]').text()).toBe("line 1\nline 2");
    expect(wrapper.get('[data-testid="logs-line-count"]').text()).toBe("2 Zeilen");

    vi.mocked(getLogs).mockResolvedValue("line 1\n");
    await search(wrapper);
    expect(wrapper.get('[data-testid="logs-line-count"]').text()).toBe("1 Zeile");
  });

  it("searches all lines case-sensitively when the fields are cleared", async () => {
    const wrapper = mountView();
    await wrapper.get("#logs-tail").setValue("");
    await wrapper.get("#logs-ignore-case").setValue(false);
    await search(wrapper);
    expect(getLogs).toHaveBeenCalledWith({
      source: "app",
      level: undefined,
      grep: undefined,
      exclude: undefined,
      ignoreCase: false,
      context: undefined,
      tail: undefined,
    });
  });

  it("searches the cron log and links its download", async () => {
    const wrapper = mountView();
    await wrapper.get("#logs-source-cron").setValue(true);
    await search(wrapper);
    expect(getLogs).toHaveBeenCalledWith(expect.objectContaining({ source: "cron" }));
    expect(wrapper.get('[data-testid="logs-download"]').attributes("href")).toBe(
      "/api/logs?source=cron&ignoreCase=true&tail=500&download=true",
    );
  });

  it("searches for errors or warnings with the level filter", async () => {
    const wrapper = mountView();
    expect(wrapper.get<HTMLInputElement>("#logs-level-all").element.checked).toBe(true);

    await wrapper.get("#logs-level-error").setValue(true);
    await search(wrapper);
    expect(getLogs).toHaveBeenLastCalledWith(expect.objectContaining({ level: "error" }));
    expect(wrapper.get('[data-testid="logs-download"]').attributes("href")).toBe(
      "/api/logs?level=error&ignoreCase=true&tail=500&download=true",
    );

    await wrapper.get("#logs-level-warn").setValue(true);
    await search(wrapper);
    expect(getLogs).toHaveBeenLastCalledWith(expect.objectContaining({ level: "warn" }));

    await wrapper.get("#logs-level-all").setValue(true);
    await search(wrapper);
    expect(getLogs).toHaveBeenLastCalledWith(expect.objectContaining({ level: undefined }));
  });

  it("shows when nothing matches", async () => {
    vi.mocked(getLogs).mockResolvedValue("");
    const wrapper = mountView();
    await search(wrapper);
    expect(wrapper.get('[data-testid="logs-line-count"]').text()).toBe("Keine Treffer");
    expect(wrapper.find('[data-testid="logs-output"]').exists()).toBe(false);
  });

  it("shows the error message of the backend", async () => {
    const response = {
      status: 400,
      statusText: "Bad Request",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: JSON.stringify({
        error: { code: "INVALID_PAYLOAD", detail: "Invalid regular expression in 'grep'" },
      }),
    };
    vi.mocked(getLogs).mockRejectedValue(
      new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, response),
    );
    const wrapper = mountView();
    await wrapper.get("#logs-grep").setValue("(");
    await search(wrapper);
    expect(wrapper.get('[data-testid="logs-error"]').text()).toBe(
      "Invalid regular expression in 'grep'",
    );
  });

  it("fetches again when searching with the same filter", async () => {
    const wrapper = mountView();
    await search(wrapper);
    vi.mocked(getLogs).mockResolvedValue("line 1\nline 2\nline 3\n");
    await search(wrapper);
    expect(getLogs).toHaveBeenCalledTimes(2);
    expect(vi.mocked(getLogs).mock.calls[0]).toEqual(vi.mocked(getLogs).mock.calls[1]);
    expect(wrapper.get('[data-testid="logs-line-count"]').text()).toBe("3 Zeilen");
  });

  it("links the download to the last searched filter", async () => {
    const wrapper = mountView();
    const download = () => wrapper.get('[data-testid="logs-download"]').attributes("href");
    expect(download()).toBe("/api/logs?ignoreCase=true&tail=500&download=true");

    await wrapper.get("#logs-grep").setValue("Error");
    await search(wrapper);
    await wrapper.get("#logs-grep").setValue("typed but not searched");
    expect(download()).toBe("/api/logs?grep=Error&ignoreCase=true&tail=500&download=true");
  });
});
