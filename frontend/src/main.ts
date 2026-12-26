import Aura from "@primeuix/themes/aura";
import { createPinia } from "pinia";
import PrimeVue from "primevue/config";
import ConfirmationService from "primevue/confirmationservice";
import ToastService from "primevue/toastservice";
import Tooltip from "primevue/tooltip";
import { createApp } from "vue";

import App from "@/App.vue";
import "@/assets/main.css";
import { showGlobalErrorToast } from "@/composables/useNotifications";
import { removeOutdatedDrafts } from "@/helpers/draftStorage";
import { getPrimeVueLocale, i18n } from "@/i18n";
import router from "@/router";

const app = createApp(App);
app.use(ConfirmationService);
app.use(ToastService);

app.use(PrimeVue, {
  locale: getPrimeVueLocale(i18n.global.locale.value),
  theme: {
    preset: Aura,
    options: {
      // disabling dark mode for now as otherwise every view needs to be verified for dark mode compatibility
      darkModeSelector: ".never-dark-mode",
      cssLayer: {
        name: "primevue",
        // the ordering makes sure tailwind classes have higher specificity
        order: "theme, base, primevue",
      },
    },
  },
});

app.use(i18n);
app.use(createPinia());
app.use(router);
app.directive("tooltip", Tooltip);

function errorHandler(err: unknown) {
  showGlobalErrorToast(i18n.global.t("common.unexpectedError", { error: String(err) }));
}

app.config.errorHandler = errorHandler;

// rejected promises do not go to Vue and need to be caught like this
window.addEventListener("unhandledrejection", (event) => {
  errorHandler(event.reason);
});

removeOutdatedDrafts();

app.mount("#app");
