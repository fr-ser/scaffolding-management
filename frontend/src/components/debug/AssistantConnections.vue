<script setup lang="ts">
import Button from "primevue/button";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import {
  disconnectAssistant,
  getAssistantConnections,
  getErrorDetail,
  isAppErrorCode,
} from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import {
  type AssistantConnectionEntry,
  type AssistantConnections,
  ErrorCode,
} from "@/global/types/backendTypes";
import { formatRelativeTime, formatTimestamp } from "@/helpers/timestamps";

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();

const data = ref<AssistantConnections>();
/** When the list was loaded, in milliseconds, so the ages do not change until it is reloaded. */
const loadedAt = ref(0);
const errorMessage = ref<string>();
const isTurnedOff = ref(false);
const isLoading = ref(false);

async function load() {
  isLoading.value = true;
  errorMessage.value = undefined;
  isTurnedOff.value = false;
  try {
    data.value = await getAssistantConnections();
    loadedAt.value = Date.now();
  } catch (error) {
    data.value = undefined;
    if (isAppErrorCode(error, ErrorCode.ROUTE_NOT_FOUND)) isTurnedOff.value = true;
    else
      errorMessage.value =
        getErrorDetail(error) ?? t("assistants.loadFailed", { error: String(error) });
  } finally {
    isLoading.value = false;
  }
}

async function disconnect({ id, shortId, clientName, userName }: AssistantConnectionEntry) {
  const isConfirmed = await confirm.showConfirmation(
    t("assistants.disconnectMessage", { name: clientName, id: shortId, userName }),
    { acceptLabel: t("assistants.disconnect") },
  );
  if (!isConfirmed) return;

  try {
    await disconnectAssistant(id);
    notifications.showNotification(t("assistants.disconnected"), "success");
  } catch (error) {
    // not for one that is gone already, e.g. as it was disconnected in another window
    if (!isAppErrorCode(error, ErrorCode.ENTITY_NOT_FOUND)) {
      notifications.showNotification(
        t("common.unexpectedError", { error: String(error) }),
        "error",
        6000,
      );
      return;
    }
  }
  await load();
}

onMounted(load);
</script>

<template>
  <div class="flex flex-col gap-3 wrap-anywhere">
    <div>
      <Button
        :label="t('common.refresh')"
        icon="pi pi-refresh"
        severity="secondary"
        :loading="isLoading"
        @click="load"
      />
    </div>
    <p v-if="errorMessage" class="text-red-600" data-testid="assistants-error">
      {{ errorMessage }}
    </p>
    <p v-else-if="isTurnedOff" data-testid="assistants-message">{{ t("assistants.turnedOff") }}</p>
    <template v-else-if="data">
      <p>{{ t("assistants.hint") }}</p>
      <p>
        {{ t("assistants.address") }} <code>{{ data.mcpUrl }}</code>
      </p>
      <p v-if="data.connections.length === 0" data-testid="assistants-message">
        {{ t("assistants.empty") }}
      </p>
      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="connection in data.connections"
          :key="connection.id"
          class="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-300 bg-white p-3"
          data-testid="assistant-connection"
        >
          <div>
            <p class="font-bold">{{ connection.clientName }} ({{ connection.shortId }})</p>
            <p>{{ t("assistants.user", { userName: connection.userName }) }}</p>
            <p>{{ connection.canWrite ? t("assistants.canWrite") : t("assistants.canRead") }}</p>
            <p class="text-gray-500">
              {{ t("assistants.connected", { date: formatTimestamp(connection.createdAt) }) }}
            </p>
            <p class="text-gray-500">
              {{
                t("assistants.lastUse", {
                  date: formatTimestamp(connection.lastUse),
                  relative: formatRelativeTime(connection.lastUse, loadedAt),
                })
              }}
            </p>
          </div>
          <Button
            :label="t('assistants.disconnect')"
            severity="danger"
            outlined
            @click="disconnect(connection)"
          />
        </li>
      </ul>
    </template>
  </div>
</template>
