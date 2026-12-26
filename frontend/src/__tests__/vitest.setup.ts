import { createTestingPinia } from "@pinia/testing";
import { config } from "@vue/test-utils";
import ConfirmationService from "primevue/confirmationservice";
import ToastService from "primevue/toastservice";
import { vi } from "vitest";

import { i18n } from "@/i18n";

config.global.plugins = [
  // a test that needs another state of the store passes its own testing pinia
  createTestingPinia({ createSpy: vi.fn }),
  ToastService,
  ConfirmationService,
  i18n,
];
config.global.renderStubDefaultSlot = true;
