<script setup lang="ts">
import Button from "primevue/button";
import Menubar from "primevue/menubar";
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";

import { UserPermissions } from "@/global/types/backendTypes";
import * as routes from "@/helpers/routes";
import { useUserStore } from "@/store";

const route = useRoute();
const userStore = useUserStore();
const VITE_COMPANY_NAME = import.meta.env.VITE_COMPANY_NAME;

// A double click or double tap on the title toggles the hidden debug item.
// Clicks are counted by hand, as mobile browsers do not reliably fire `dblclick` on a double tap.
const DOUBLE_CLICK_MS = 500;
const showDebugItem = ref(false);
// -Infinity: a first click right after loading the page is no double click
let lastTitleClick = -Infinity;

function onTitleClick() {
  const now = Date.now();
  if (now - lastTitleClick <= DOUBLE_CLICK_MS) {
    showDebugItem.value = !showDebugItem.value;
    lastTitleClick = -Infinity;
  } else {
    lastTitleClick = now;
  }
}

// the item is shown when the page is opened on (or navigated to) the debug page
watch(
  () => route.path,
  (path) => {
    if (path === routes.getDebugPath()) showDebugItem.value = true;
  },
  { immediate: true },
);

const items = computed(() => {
  const baseRoutes = [
    {
      label: "Kunden",
      icon: "pi pi-user",
      route: routes.getClientListPath(),
    },
    {
      label: "Aufträge",
      icon: "pi pi-shop",
      route: routes.getOrderListPath(),
    },
  ];

  if (userStore.permissions.includes(UserPermissions.SUB_ORDERS_VIEW)) {
    baseRoutes.push({
      label: "Berichte",
      icon: "pi pi-sitemap",
      route: routes.getReportingPath(),
    });
  }

  if (userStore.permissions.includes(UserPermissions.DOCUMENTS_VIEW)) {
    baseRoutes.push({
      label: "Dokumente",
      icon: "pi pi-file-pdf",
      route: routes.getDocumentListPath(),
    });
  }

  if (userStore.permissions.includes(UserPermissions.ARTICLES_VIEW)) {
    baseRoutes.push({
      label: "Artikel",
      icon: "pi pi-list",
      route: routes.getArticleListPath(),
    });
  }

  if (showDebugItem.value && userStore.permissions.includes(UserPermissions.DEBUG_PAGE_VIEW)) {
    baseRoutes.push({
      label: "Debug",
      icon: "pi pi-wrench",
      route: routes.getDebugPath(),
    });
  }

  return baseRoutes;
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
        <span class="app-title" data-testid="app-title" @click="onTitleClick">
          {{ VITE_COMPANY_NAME }}
        </span>
        <Button
          icon="pi pi-sign-out"
          text
          rounded
          severity="secondary"
          aria-label="Abmelden"
          v-tooltip.bottom="'Abmelden'"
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
  cursor: default;
  // a double tap must neither select the text nor zoom
  user-select: none;
  touch-action: manipulation;
}

.menu-item-active {
  background-color: var(--p-surface-50);
  color: var(--p-primary-700);
  border-bottom: 2px solid var(--p-primary-500);
  font-weight: 500;
}
</style>
