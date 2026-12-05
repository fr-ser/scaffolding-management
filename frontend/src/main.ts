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
import { ValidationError } from "@/helpers/utils";
import router from "@/router";

const app = createApp(App);
app.use(ConfirmationService);
app.use(ToastService);

app.use(PrimeVue, {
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

app.use(createPinia());
app.use(router);
app.directive("tooltip", Tooltip);

function errorHandler(err: unknown) {
  // validation errors have already shown their own message to the user
  if (err instanceof ValidationError) return;
  showGlobalErrorToast("Ein Fehler ist aufgetreten: " + String(err));
}

app.config.errorHandler = errorHandler;

// rejected promises do not go to Vue and need to be caught like this
window.addEventListener("unhandledrejection", (event) => {
  errorHandler(event.reason);
});

app.mount("#app");
