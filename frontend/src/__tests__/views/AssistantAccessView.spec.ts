import { clickButton } from "../helpers/mocks";
import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { allowAssistantAccess, getAssistantAccessRequest } from "@/backendClient";
import AssistantAccessView from "@/views/AssistantAccessView.vue";

const query = { client_id: "client", state: "state" };
vi.mock("vue-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-router")>()),
  useRoute: () => ({ query }),
}));
vi.mock("@/backendClient", () => ({
  allowAssistantAccess: vi.fn(),
  getAssistantAccessRequest: vi.fn(),
}));

const request = {
  clientName: "Claude",
  redirectHost: "claude.ai",
  cancelUrl: "https://claude.ai/callback?error=access_denied",
  userName: "partner",
};

function getAxiosError(status: number) {
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });
}

async function mountView() {
  const wrapper = mount(AssistantAccessView, { global: { plugins: [PrimeVue] } });
  await flushPromises();
  return wrapper;
}

describe("AssistantAccessView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAssistantAccessRequest).mockResolvedValue(request);
  });

  it("says who asks, with which login and where the data goes", async () => {
    const wrapper = await mountView();
    expect(getAssistantAccessRequest).toHaveBeenCalledExactlyOnceWith(query);
    expect(wrapper.text()).toContain("„Claude“ möchte");
    expect(wrapper.text()).toContain("Verwendet Ihre Anmeldung: partner");
    expect(wrapper.text()).toContain("gehen an claude.ai");
    expect(wrapper.get("a").attributes("href")).toBe(request.cancelUrl);
    expect(allowAssistantAccess).not.toHaveBeenCalled();
  });

  it("only allows to read unless the user chooses more", async () => {
    vi.mocked(allowAssistantAccess).mockRejectedValue(getAxiosError(500));
    const wrapper = await mountView();
    expect(wrapper.findAll("label").map((label) => label.text())).toEqual([
      "Nur lesen",
      "Lesen und ändern",
    ]);
    expect(wrapper.text()).toContain("Darf nichts ändern");
    await clickButton(wrapper, "Erlauben");
    expect(allowAssistantAccess).toHaveBeenLastCalledWith(query, false);
  });

  it("lets the user allow changes and says what stays forbidden", async () => {
    vi.mocked(allowAssistantAccess).mockRejectedValue(getAxiosError(500));
    const wrapper = await mountView();
    await wrapper.get("#access-write").setValue();
    expect(wrapper.text()).toContain("anlegen und ändern, soweit Sie das dürfen");
    expect(wrapper.text()).not.toContain("Darf nichts ändern");
    expect(wrapper.text()).toContain("Dokumente für die Kunden erstellen");
    expect(wrapper.text()).toContain("Darf nichts versenden und nichts löschen, außer");
    await clickButton(wrapper, "Erlauben");
    expect(allowAssistantAccess).toHaveBeenCalledExactlyOnceWith(query, true);
  });

  it("names a program on the device instead of its host", async () => {
    vi.mocked(getAssistantAccessRequest).mockResolvedValue({
      ...request,
      redirectHost: "localhost",
    });
    expect((await mountView()).text()).toContain("ein Programm auf diesem Gerät");
  });

  it.each([
    [400, "Diese Anfrage ist ungültig"],
    [403, "können keine KI-Assistenten verbunden werden"],
    [404, "ist ausgeschaltet"],
    [500, "Ein Fehler ist aufgetreten"],
  ])("explains the status %i and offers nothing to allow", async (status, message) => {
    vi.mocked(getAssistantAccessRequest).mockRejectedValue(getAxiosError(status));
    const wrapper = await mountView();
    expect(wrapper.get('[data-testid="access-error"]').text()).toContain(message);
    expect(wrapper.findAll("button")).toHaveLength(0);
  });

  it("explains a failed permission", async () => {
    vi.mocked(allowAssistantAccess).mockRejectedValue(getAxiosError(400));
    const wrapper = await mountView();
    await clickButton(wrapper, "Erlauben");
    expect(allowAssistantAccess).toHaveBeenCalledExactlyOnceWith(query, false);
    expect(wrapper.get('[data-testid="access-error"]').text()).toContain("ungültig");
  });
});
