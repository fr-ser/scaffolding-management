import { config } from "@vue/test-utils";
import ConfirmationService from "primevue/confirmationservice";
import ToastService from "primevue/toastservice";

import { i18n } from "@/i18n";

config.global.plugins = [ToastService, ConfirmationService, i18n];
config.global.renderStubDefaultSlot = true;
