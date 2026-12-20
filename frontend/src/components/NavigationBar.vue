<script setup lang="ts">
import Button from "primevue/button";
import Menubar from "primevue/menubar";
import Select from "primevue/select";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

import { UserPermissions } from "@/global/types/backendTypes";
import * as routes from "@/helpers/routes";
import {
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  type SupportedLocale,
  getLocale,
  setLocale,
} from "@/i18n";
import { useUserStore } from "@/store";

const { t } = useI18n();
const route = useRoute();
const userStore = useUserStore();
const VITE_COMPANY_NAME = import.meta.env.VITE_COMPANY_NAME;

const items = computed(() => {
  const baseRoutes = [
    {
      label: t("navigation.clients"),
      icon: "pi pi-user",
      route: routes.getClientListPath(),
    },
    {
      label: t("navigation.orders"),
      icon: "pi pi-shop",
      route: routes.getOrderListPath(),
    },
  ];

  if (userStore.permissions.includes(UserPermissions.SUB_ORDERS_VIEW)) {
    baseRoutes.push({
      label: t("navigation.reports"),
      icon: "pi pi-sitemap",
      route: routes.getReportingPath(),
    });
  }

  if (userStore.permissions.includes(UserPermissions.DOCUMENTS_VIEW)) {
    baseRoutes.push({
      label: t("navigation.documents"),
      icon: "pi pi-file-pdf",
      route: routes.getDocumentListPath(),
    });
  }

  if (userStore.permissions.includes(UserPermissions.ARTICLES_VIEW)) {
    baseRoutes.push({
      label: t("navigation.articles"),
      icon: "pi pi-list",
      route: routes.getArticleListPath(),
    });
  }

  if (userStore.permissions.includes(UserPermissions.DEBUG_PAGE_VIEW)) {
    baseRoutes.push({
      label: t("navigation.debug"),
      icon: "pi pi-wrench",
      route: routes.getDebugPath(),
    });
  }

  return baseRoutes;
});

const localeOptions = SUPPORTED_LOCALES.map((locale) => ({
  label: LOCALE_NAMES[locale],
  value: locale,
}));
const locale = computed({
  get: getLocale,
  set: (value: SupportedLocale) => setLocale(value),
});

/** Derived from the router, so it stays correct after back/forward and links elsewhere. */
function isActive(link: string) {
  return route.path === link || route.path.startsWith(link + "/");
}
</script>

<template>
  <Menubar
    :model="items"
    :pt="{
      // fixes https://github.com/primefaces/primevue/issues/6141
      // and https://github.com/primefaces/primevue/issues/6103
      action: {
        ariaHidden: false,
      },
    }"
  >
    <template #item="{ item, props }">
      <RouterLink v-slot="{ href, navigate }" :to="item.route" custom>
        <a
          :href="href"
          v-bind="props.action"
          @click="navigate"
          :class="{ 'menu-item-active': isActive(item.route) }"
        >
          <span :class="item.icon" />
          <span>{{ item.label }}</span>
        </a>
      </RouterLink>
    </template>
    <template #end>
      <div class="flex items-center">
        <span class="app-title">
          {{ VITE_COMPANY_NAME }}
        </span>
        <Select
          v-model="locale"
          :options="localeOptions"
          optionLabel="label"
          optionValue="value"
          :ariaLabel="t('language.label')"
          size="small"
          data-testid="language-select"
        />
        <Button
          icon="pi pi-sign-out"
          text
          rounded
          severity="secondary"
          :aria-label="t('navigation.logout')"
          v-tooltip.bottom="t('navigation.logout')"
          data-testid="logout-button"
          @click="userStore.logout()"
        />
      </div>
    </template>
  </Menubar>
</template>

<style scoped lang="scss">
.app-title {
  display: block;
  max-width: 40vw;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin: 0 0.5rem 0 0.75rem;
  font-weight: 600;
}

.menu-item-active {
  background-color: var(--p-surface-50);
  color: var(--p-primary-700);
  border-bottom: 2px solid var(--p-primary-500);
  font-weight: 500;
}
</style>
