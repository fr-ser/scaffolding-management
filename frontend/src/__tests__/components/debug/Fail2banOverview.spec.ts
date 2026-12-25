import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getFail2banStatus } from "@/backendClient";
import Fail2banOverview from "@/components/debug/Fail2banOverview.vue";
import type { Fail2banJail, Fail2banJailConfig } from "@/global/types/backendTypes";

vi.mock("@/backendClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/backendClient")>()),
  getFail2banStatus: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 17, 10, 0);

const CONFIG: Fail2banJailConfig = {
  max_retry: 10,
  find_time: 3600,
  ban_time: 3600,
  ban_time_increment: true,
  max_ban_time: 7 * 24 * 3600,
  ignored_ips: ["127.0.0.1/8", "::1"],
};

const JAIL_WITHOUT_BANS: Fail2banJail = {
  name: "scaffolding",
  currently_failed: 0,
  total_failed: 1,
  total_banned: 0,
  banned_ips: [],
  bans: [],
  config: CONFIG,
};

function mountComponent() {
  return mount(Fail2banOverview, { global: { plugins: [PrimeVue] } });
}

function jail(wrapper: ReturnType<typeof mountComponent>, name: string) {
  return wrapper.get(`[data-testid="fail2ban-jail-${name}"]`);
}

/** The terms and values of the `index`th list of the jail: the counters, then the configuration. */
function terms(section: ReturnType<typeof jail>, index: number) {
  const list = section.findAll("dl")[index];
  return list
    .findAll("dt")
    .map((term, termIndex) => [term.text(), list.findAll("dd")[termIndex].text()]);
}

function counters(section: ReturnType<typeof jail>) {
  return terms(section, 0);
}

function banRows(section: ReturnType<typeof jail>) {
  return section.findAll("tbody tr").map((row) => row.findAll("td").map((cell) => cell.text()));
}

describe("Fail2banOverview", () => {
  beforeEach(() => {
    // only the clock: the promises of the requests must still resolve
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [
        JAIL_WITHOUT_BANS,
        {
          name: "sshd",
          currently_failed: 2,
          total_failed: 1234,
          total_banned: 3,
          banned_ips: ["203.0.113.5", "2001:db8::9"],
          bans: [
            // since 30 minutes, for another 30 minutes
            {
              ip: "203.0.113.5",
              banned_since: (NOW - 1800_000) / 1000,
              banned_until: (NOW + 1800_000) / 1000,
            },
            { ip: "2001:db8::9", banned_since: (NOW - 3 * 3600_000) / 1000, banned_until: null },
          ],
          config: { ...CONFIG, max_retry: 5 },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the counters and bans of every jail in German time", async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(getFail2banStatus).toHaveBeenCalledTimes(1);
    const app = jail(wrapper, "scaffolding");
    expect(app.get("h2").text()).toBe("Anmeldungen in der App scaffolding");
    expect(counters(app)).toEqual([
      ["Fehlversuche, die für eine Sperre zählen", "0"],
      ["Fehlversuche seit dem Start von fail2ban", "1"],
      ["Sperren seit dem Start von fail2ban", "0"],
    ]);
    expect(app.text()).toContain("Keine gesperrten Adressen.");
    expect(app.find("table").exists()).toBe(false);

    const ssh = jail(wrapper, "sshd");
    expect(ssh.get("h2").text()).toBe("SSH-Anmeldungen sshd");
    expect(counters(ssh)[1]).toEqual(["Fehlversuche seit dem Start von fail2ban", "1234"]);
    expect(ssh.findAll("th").map((cell) => cell.text())).toEqual([
      "IP-Adresse",
      "Gesperrt seit",
      "Gesperrt bis",
    ]);
    expect(banRows(ssh)).toEqual([
      [
        "203.0.113.5",
        "Gesperrt seit: 17.12.2026, 10:30 (vor 30 Minuten)",
        "Gesperrt bis: 17.12.2026, 11:30 (in 30 Minuten)",
      ],
      [
        "2001:db8::9",
        "Gesperrt seit: 17.12.2026, 08:00 (vor 3 Stunden)",
        "Gesperrt bis: dauerhaft",
      ],
    ]);
  });

  it("shows the configuration of every jail", async () => {
    const wrapper = mountComponent();
    await flushPromises();
    expect(terms(jail(wrapper, "scaffolding"), 1)).toEqual([
      ["Fehlversuche bis zur Sperre", "10"],
      ["Zeitraum, in dem sie zählen", "1 Stunde"],
      ["Dauer der Sperre", "1 Stunde"],
      ["Weitere Sperren derselben Adresse", "jedes Mal länger, höchstens 1 Woche"],
      ["Nie gesperrte Adressen", "127.0.0.1/8, ::1"],
    ]);
    expect(terms(jail(wrapper, "sshd"), 1)[0]).toEqual(["Fehlversuche bis zur Sperre", "5"]);
  });

  it.each<[string, Partial<Fail2banJailConfig>, string[][]]>([
    [
      "bans of the same length",
      { find_time: 36 * 3600, ban_time: 5400, ban_time_increment: false, max_ban_time: null },
      [
        ["Zeitraum, in dem sie zählen", "36 Stunden"],
        ["Dauer der Sperre", "90 Minuten"],
        ["Weitere Sperren derselben Adresse", "gleich lang"],
      ],
    ],
    [
      "longer bans without a limit",
      { max_ban_time: null },
      [["Weitere Sperren derselben Adresse", "jedes Mal länger"]],
    ],
    ["no ignored addresses", { ignored_ips: [] }, [["Nie gesperrte Adressen", "keine"]]],
  ])("shows a configuration with %s", async (_name, config, expected) => {
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [{ ...JAIL_WITHOUT_BANS, config: { ...CONFIG, ...config } }],
    });
    const wrapper = mountComponent();
    await flushPromises();
    expect(terms(jail(wrapper, "scaffolding"), 1)).toEqual(expect.arrayContaining(expected));
  });

  it("shows permanent bans without further ones", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [{ ...JAIL_WITHOUT_BANS, config: { ...CONFIG, ban_time: null } }],
    });
    const wrapper = mountComponent();
    await flushPromises();
    expect(terms(jail(wrapper, "scaffolding"), 1).slice(2)).toEqual([
      ["Dauer der Sperre", "dauerhaft"],
      ["Nie gesperrte Adressen", "127.0.0.1/8, ::1"],
    ]);
  });

  it("says that the configuration could not be read", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [{ ...JAIL_WITHOUT_BANS, config: null }],
    });
    const wrapper = mountComponent();
    await flushPromises();
    expect(jail(wrapper, "scaffolding").text()).toContain(
      "Die Konfiguration konnte nicht gelesen werden.",
    );
  });

  it("lists only the addresses of a jail with many bans", async () => {
    const ips = [1, 2, 3, 4, 5, 6].map((host) => `203.0.113.${host}`);
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [
        {
          name: "scaffolding-scanner",
          currently_failed: 0,
          total_failed: 60,
          total_banned: 8,
          banned_ips: ips,
          bans: null,
          config: CONFIG,
        },
      ],
    });
    const wrapper = mountComponent();
    await flushPromises();

    const scanner = jail(wrapper, "scaffolding-scanner");
    expect(scanner.text()).toContain("6 gesperrte Adressen:");
    expect(scanner.findAll("li").map((item) => item.text())).toEqual(ips);
    expect(scanner.find("table").exists()).toBe(false);
  });

  it("names an unknown jail by its jail name", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue({
      state: "running",
      jails: [{ ...JAIL_WITHOUT_BANS, name: "nginx" }],
    });
    const wrapper = mountComponent();
    await flushPromises();
    expect(jail(wrapper, "nginx").get("h2").text()).toBe("nginx nginx");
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
