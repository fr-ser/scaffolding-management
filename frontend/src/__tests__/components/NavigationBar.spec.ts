import { createTestingPinia } from "@pinia/testing";
import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import Select from "primevue/select";
import Tooltip from "primevue/tooltip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import NavigationBar from "@/components/NavigationBar.vue";
import { UserPermissions } from "@/global/types/backendTypes";
import { getLocale } from "@/i18n";
import { useUserStore } from "@/store";

/** Menubar switches to its mobile layout (a button that opens the items) if the query matches. */
function stubMatchMedia(isMobile: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isMobile,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

async function mountAt(path: string, permissions?: UserPermissions[]) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  await router.isReady();
  const wrapper = mount(NavigationBar, {
    global: {
      directives: { tooltip: Tooltip },
      plugins: [
        router,
        PrimeVue,
        createTestingPinia({
          createSpy: vi.fn,
          ...(permissions && { initialState: { user: { permissions } } }),
        }),
      ],
    },
  });
  await flushPromises();
  return { wrapper, router };
}

type Wrapper = Awaited<ReturnType<typeof mountAt>>["wrapper"];

function itemLabels(wrapper: Wrapper) {
  // only the item links: the button of the mobile layout is a link too
  return wrapper.findAll("a[href]").map((link) => link.text());
}

function activeLabels(wrapper: Wrapper) {
  return wrapper.findAll("a.menu-item-active").map((link) => link.text());
}

describe("NavigationBar", () => {
  beforeEach(() => {
    stubMatchMedia(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the debug item to users with the debug page", async () => {
    const { wrapper } = await mountAt("/clients");
    expect(itemLabels(wrapper)).toEqual([
      "Kunden",
      "Aufträge",
      "Berichte",
      "Dokumente",
      "Artikel",
      "Debug",
    ]);
  });

  it("never shows the debug item to users without the debug page", async () => {
    // e.g. the read-only user, which may read the logs only through the API
    const permissions = Object.values(UserPermissions).filter(
      (permission) => permission !== UserPermissions.DEBUG_PAGE_VIEW,
    );
    const { wrapper } = await mountAt("/debug", permissions);
    expect(itemLabels(wrapper)).not.toContain("Debug");
  });

  it("marks the active item from the route", async () => {
    expect(activeLabels((await mountAt("/documents")).wrapper)).toEqual(["Dokumente"]);
    expect(activeLabels((await mountAt("/clients/5")).wrapper)).toEqual(["Kunden"]);
    expect(activeLabels((await mountAt("/clients/5/edit")).wrapper)).toEqual(["Kunden"]);

    const { wrapper, router } = await mountAt("/orders");
    expect(activeLabels(wrapper)).toEqual(["Aufträge"]);
    await router.push("/articles");
    expect(activeLabels(wrapper)).toEqual(["Artikel"]);
    await router.back();
    await flushPromises();
    expect(activeLabels(wrapper)).toEqual(["Aufträge"]);
  });

  it("marks the debug item as active on the debug page", async () => {
    const { wrapper } = await mountAt("/debug");
    expect(activeLabels(wrapper)).toEqual(["Debug"]);
  });

  it("logs out with the button", async () => {
    const { wrapper } = await mountAt("/clients");
    const userStore = useUserStore();
    await wrapper.get('[data-testid="logout-button"]').trigger("click");
    expect(userStore.logout).toHaveBeenCalledOnce();
  });

  it("switches the language of the web interface", async () => {
    const { wrapper } = await mountAt("/clients");

    wrapper.getComponent(Select).vm.$emit("update:modelValue", "en");
    await flushPromises();

    expect(getLocale()).toBe("en");
    expect(itemLabels(wrapper)).toEqual([
      "Clients",
      "Orders",
      "Reports",
      "Documents",
      "Articles",
      "Debug",
    ]);
    expect(wrapper.get('[data-testid="logout-button"]').attributes("aria-label")).toBe("Log out");
  });

  it("behaves the same in the mobile layout", async () => {
    stubMatchMedia(true);
    const { wrapper } = await mountAt("/clients");
    expect(wrapper.find(".p-menubar-mobile").exists()).toBe(true);
    await wrapper.get(".p-menubar-button").trigger("click");
    expect(itemLabels(wrapper)).toContain("Debug");
    // the logout stays visible without opening the menu
    expect(wrapper.get('[data-testid="logout-button"]').isVisible()).toBe(true);
  });
});
