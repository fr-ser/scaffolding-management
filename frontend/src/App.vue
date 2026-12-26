<script setup lang="ts">
import ConfirmDialog from "primevue/confirmdialog";
import Toast from "primevue/toast";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterView, useRoute } from "vue-router";

import { reportDevice } from "@/backendClient";
import NavigationBar from "@/components/NavigationBar.vue";
import { setGlobalToastRef } from "@/composables/useNotifications";
import { useUserStore } from "@/store";

const { t } = useI18n();
const userStore = useUserStore();
const route = useRoute();
const toast = ref();
// set only by the UAT build (`make uat-deploy`), so testers never mistake it for production
const IS_UAT = import.meta.env.VITE_UAT === "true";

onMounted(() => {
  userStore.loadPermissions();
  // only for the log: a failure must not bother the user with an error message
  reportDevice().catch(() => {});
  setGlobalToastRef(toast);
});
</script>

<template>
  <div class="h-screen flex flex-col overflow-hidden w-full">
    <Toast class="w-3/4 sm:w-max" group="global" ref="toast" />
    <!-- a long word in the message, e.g. a file name, would make the dialog wider than a phone screen -->
    <!-- long button labels wrap onto a second row on a phone -->
    <ConfirmDialog
      class="w-max"
      pt:message:class="wrap-anywhere"
      pt:footer:class="flex-wrap"
    ></ConfirmDialog>
    <div v-if="IS_UAT" class="bg-amber-100 text-amber-900 text-xs text-center py-0.5">
      {{ t("common.uatBanner") }}
    </div>
    <NavigationBar />
    <div class="px-3 py-3 bg-neutral-100 grow overflow-auto">
      <!-- the key gives every entry its own form: two routes with the same view would share one with its old values -->
      <RouterView :key="route.path" />
    </div>
  </div>
</template>
