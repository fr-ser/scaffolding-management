import { createTestingPinia } from "@pinia/testing";
import { config } from "@vue/test-utils";
import ConfirmationService from "primevue/confirmationservice";
import ToastService from "primevue/toastservice";
import { vi } from "vitest";

import { i18n } from "@/i18n";

// Creating it makes it the active pinia, which components without an installed one use.
// It is no global plugin, as Vue warns about a second pinia if a test passes its own (e.g. with another state).
createTestingPinia({ createSpy: vi.fn });

config.global.plugins = [ToastService, ConfirmationService, i18n];
config.global.renderStubDefaultSlot = true;
