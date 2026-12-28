import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getFail2banStatus } from "@/backendClient";
import Fail2banOverview from "@/components/debug/Fail2banOverview.vue";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  getFail2banStatus: vi.fn(),
}));

const APP_JAIL = {
  name: "scaffolding",
  status: "Status for the jail: scaffolding\n|- Filter",
  settings: "[DEFAULT]\nbantime = 1h\n\n[scaffolding]\nmaxretry = 10",
};
const SSH_JAIL = {
  name: "sshd",
  status: "Status for the jail: sshd\n|- Filter",
  settings: null,
};

function mountComponent() {
  return mount(Fail2banOverview, { global: { plugins: [PrimeVue] } });
}

describe("Fail2banOverview", () => {
  beforeEach(() => {
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [APP_JAIL, SSH_JAIL],
    });
  });

  it("shows the output of fail2ban and the settings of every jail as they are", async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(getFail2banStatus).toHaveBeenCalledTimes(1);
    const app = wrapper.get('[data-testid="fail2ban-jail-scaffolding"]');
    expect(app.get("h2").text()).toBe("scaffolding");
    expect(app.findAll("pre").map((text) => text.element.textContent)).toEqual([
      APP_JAIL.status,
      APP_JAIL.settings,
    ]);

    const ssh = wrapper.get('[data-testid="fail2ban-jail-sshd"]');
    expect(ssh.findAll("pre").map((text) => text.element.textContent)).toEqual([SSH_JAIL.status]);
    expect(ssh.text()).toContain("Die Konfiguration konnte nicht gelesen werden.");
  });

  it("reloads the status", async () => {
    const wrapper = mountComponent();
    await flushPromises();
    vi.mocked(getFail2banStatus).mockResolvedValue({ state: "running", jails: [] });

    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(getFail2banStatus).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-testid="fail2ban-jail-sshd"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="fail2ban-message"]').text()).toBe(
      "fail2ban läuft, überwacht aber keine Anmeldungen.",
    );
  });

  it("says that fail2ban is not installed, e.g. in development", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue({ state: "not_installed" });
    const wrapper = mountComponent();
    await flushPromises();
    expect(wrapper.get('[data-testid="fail2ban-message"]').text()).toBe(
      "fail2ban ist auf diesem Server nicht installiert.",
    );
  });

  it("warns that fail2ban is not running, with the reason", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "not_running",
      detail: "Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?",
    });
    const wrapper = mountComponent();
    await flushPromises();
    const message = wrapper.get('[data-testid="fail2ban-message"]');
    expect(message.text()).toBe(
      "fail2ban läuft nicht, es werden also keine IP-Adressen gesperrt: " +
        "Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?",
    );
    expect(message.classes()).toContain("text-red-600");
  });

  it("shows the error message of the backend", async () => {
    const response = {
      status: 403,
      statusText: "Forbidden",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "WRONG_ROLE", detail: "Missing permission" } },
    };
    vi.mocked(getFail2banStatus).mockRejectedValue(
      new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, response),
    );
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.get('[data-testid="fail2ban-error"]').text()).toBe("Missing permission");
    expect(wrapper.find('[data-testid="fail2ban-message"]').exists()).toBe(false);
  });
});
