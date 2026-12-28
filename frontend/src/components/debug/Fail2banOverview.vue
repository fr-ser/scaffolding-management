<script setup lang="ts">
import Button from "primevue/button";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorDetail, getFail2banStatus } from "@/backendClient";
import type { Fail2banStatus } from "@/global/types/backendTypes";

const { t } = useI18n();

const status = ref<Fail2banStatus>();
const errorMessage = ref<string>();
const isLoading = ref(false);

async function load() {
  isLoading.value = true;
  errorMessage.value = undefined;
  try {
    status.value = await getFail2banStatus();
  } catch (error) {
    status.value = undefined;
    errorMessage.value =
      getErrorDetail(error) ?? t("debug.fail2ban.loadFailed", { error: String(error) });
  } finally {
    isLoading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <Button
        :label="t('common.refresh')"
        icon="pi pi-refresh"
        severity="secondary"
        :loading="isLoading"
        @click="load"
      />
    </div>
    <p v-if="errorMessage" class="text-red-600" data-testid="fail2ban-error">
      {{ errorMessage }}
    </p>
    <p v-else-if="status?.state === 'not_installed'" data-testid="fail2ban-message">
      {{ t("debug.fail2ban.notInstalled") }}
    </p>
    <p
      v-else-if="status?.state === 'not_running'"
      class="text-red-600"
      data-testid="fail2ban-message"
    >
      {{ t("debug.fail2ban.notRunning", { detail: status.detail }) }}
    </p>
    <template v-else-if="status?.state === 'running'">
      <p v-if="status.jails.length === 0" data-testid="fail2ban-message">
        {{ t("debug.fail2ban.noJails") }}
      </p>
      <section
        v-for="jail in status.jails"
        :key="jail.name"
        class="jail"
        :data-testid="`fail2ban-jail-${jail.name}`"
      >
        <h2 class="jail-title">{{ jail.name }}</h2>
        <div class="flex flex-col gap-2 p-3">
          <pre class="plain-text">{{ jail.status }}</pre>
          <h3 class="text-sm font-bold">{{ t("debug.fail2ban.configuration") }}</h3>
          <p v-if="jail.settings === null" class="text-gray-500">
            {{ t("debug.fail2ban.noConfiguration") }}
          </p>
          <pre v-else class="plain-text">{{ jail.settings }}</pre>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* a box with a title bar, so that it is clear where each jail starts and ends */
.jail {
  border: 1px solid var(--p-surface-300);
  border-radius: 6px;
  overflow: hidden;
}

.jail-title {
  padding: 0.5rem 0.75rem;
  background-color: var(--p-surface-100);
  border-bottom: 1px solid var(--p-surface-300);
  font-weight: bold;
}

.plain-text {
  font-family: monospace;
  font-size: 0.8rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  /* fail2ban separates labels and values with tabs, which are too wide for a phone */
  tab-size: 2;
}
</style>
