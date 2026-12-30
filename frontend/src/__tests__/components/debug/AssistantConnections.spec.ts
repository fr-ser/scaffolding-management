import { clickButton } from "../../helpers/mocks";
import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import ConfirmationService from "primevue/confirmationservice";
import ToastService from "primevue/toastservice";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { disconnectAssistant, getAssistantConnections } from "@/backendClient";
import AssistantConnections from "@/components/debug/AssistantConnections.vue";
import { type AssistantConnectionEntry, ErrorCode } from "@/global/types/backendTypes";

const showConfirmation = vi.hoisted(() => vi.fn());
vi.mock("@/composables/useConfirmations", () => ({ default: () => ({ showConfirmation }) }));
vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  disconnectAssistant: vi.fn(),
  getAssistantConnections: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 16, 12, 0);
const connection: AssistantConnectionEntry = {
  id: "0a1b2c3d-long",
  shortId: "0a1b2c3d",
  clientName: "Claude",
  userName: "partner",
  canWrite: false,
  createdAt: (NOW - 49 * 3600_000) / 1000,
  lastUse: (NOW - 10 * 60_000) / 1000,
};

function getAxiosError(status: number, code: ErrorCode) {
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code } },
  });
}

async function mountComponent() {
  const wrapper = mount(AssistantConnections, {
    global: { plugins: [PrimeVue, ConfirmationService, ToastService] },
  });
  await flushPromises();
  return wrapper;
}

describe("AssistantConnections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.mocked(getAssistantConnections).mockResolvedValue({
      mcpUrl: "https://app.example/api/mcp",
      connections: [connection],
    });
    vi.mocked(disconnectAssistant).mockResolvedValue();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists the assistants with their user and last use in German time", async () => {
    const wrapper = await mountComponent();
    expect(wrapper.text()).toContain("https://app.example/api/mcp");
    const rows = wrapper.findAll('[data-testid="assistant-connection"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].findAll("p").map((line) => line.text())).toEqual([
      "Claude (0a1b2c3d)",
      "Benutzer: partner",
      "Zugriff: nur lesen",
      "Verbunden: 14.12.2026, 12:00",
      "Zuletzt benutzt: 16.12.2026, 12:50 (vor 10 Minuten)",
    ]);
  });

  it("says which assistants may change data", async () => {
    vi.mocked(getAssistantConnections).mockResolvedValue({
      mcpUrl: "",
      connections: [{ ...connection, canWrite: true }],
    });
    expect((await mountComponent()).text()).toContain("Zugriff: lesen und ändern");
  });

  it("says when no assistant is connected", async () => {
    vi.mocked(getAssistantConnections).mockResolvedValue({ mcpUrl: "", connections: [] });
    const wrapper = await mountComponent();
    expect(wrapper.get('[data-testid="assistants-message"]').text()).toBe(
      "Es ist kein Assistent verbunden.",
    );
  });

  it("says when the access is turned off", async () => {
    vi.mocked(getAssistantConnections).mockRejectedValue(
      getAxiosError(404, ErrorCode.ROUTE_NOT_FOUND),
    );
    const wrapper = await mountComponent();
    expect(wrapper.get('[data-testid="assistants-message"]').text()).toContain("ausgeschaltet");
    expect(wrapper.find('[data-testid="assistants-error"]').exists()).toBe(false);
  });

  it("shows other errors", async () => {
    vi.mocked(getAssistantConnections).mockRejectedValue(getAxiosError(500, ErrorCode.INTERNAL));
    const wrapper = await mountComponent();
    expect(wrapper.get('[data-testid="assistants-error"]').text()).toContain(
      "konnten nicht geladen werden",
    );
  });

  it("disconnects an assistant after a confirmation and reloads the list", async () => {
    const wrapper = await mountComponent();

    showConfirmation.mockResolvedValue(false);
    await clickButton(wrapper, "Trennen");
    expect(showConfirmation.mock.calls[0][0]).toContain("„Claude“ (0a1b2c3d) von partner");
    expect(disconnectAssistant).not.toHaveBeenCalled();

    showConfirmation.mockResolvedValue(true);
    await clickButton(wrapper, "Trennen");
    expect(disconnectAssistant).toHaveBeenCalledExactlyOnceWith(connection.id);
    expect(getAssistantConnections).toHaveBeenCalledTimes(2);
  });

  it("reloads the list if the assistant is gone already, but not after another error", async () => {
    showConfirmation.mockResolvedValue(true);
    const wrapper = await mountComponent();

    vi.mocked(disconnectAssistant).mockRejectedValue(getAxiosError(500, ErrorCode.INTERNAL));
    await clickButton(wrapper, "Trennen");
    expect(getAssistantConnections).toHaveBeenCalledTimes(1);

    vi.mocked(disconnectAssistant).mockRejectedValue(
      getAxiosError(404, ErrorCode.ENTITY_NOT_FOUND),
    );
    await clickButton(wrapper, "Trennen");
    expect(getAssistantConnections).toHaveBeenCalledTimes(2);
  });
});
