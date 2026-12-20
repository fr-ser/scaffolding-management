import { config } from "@vue/test-utils";
import ConfirmationService from "primevue/confirmationservice";
import ToastService from "primevue/toastservice";
import { afterEach } from "vitest";

import { i18n, setLocale } from "@/i18n";

config.global.plugins = [ToastService, ConfirmationService, i18n];
config.global.renderStubDefaultSlot = true;

// the tests expect the German texts, so a test that switches the language must not affect the others
afterEach(() => {
  setLocale("de");
  globalThis.localStorage?.clear();
});
