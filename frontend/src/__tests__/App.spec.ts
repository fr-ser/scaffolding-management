import { createTestingPinia } from "@pinia/testing";
import { shallowMount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import App from "@/App.vue";
import { reportDevice } from "@/backendClient";
import NavigationBar from "@/components/NavigationBar.vue";

vi.mock("vue-router");
vi.mock("@/backendClient", () => ({ reportDevice: vi.fn().mockResolvedValue(undefined) }));

describe("App", () => {
  it("renders properly", () => {
    const wrapper = shallowMount(App, {
      global: {
        stubs: ["router-view"],
        plugins: [createTestingPinia({ createSpy: vi.fn })],
      },
    });

    expect(wrapper.findComponent(NavigationBar).exists()).toBe(true);
  });

  it("reports the device once when it is mounted", () => {
    shallowMount(App, {
      global: {
        stubs: ["router-view"],
        plugins: [createTestingPinia({ createSpy: vi.fn })],
      },
    });

    expect(reportDevice).toHaveBeenCalledTimes(1);
  });
});
