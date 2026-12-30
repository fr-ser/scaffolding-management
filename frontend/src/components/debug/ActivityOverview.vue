<script setup lang="ts">
import Button from "primevue/button";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import { getDatabaseOverview, getErrorDetail, getLastPageLoads } from "@/backendClient";
import type { DatabaseOverviewEntry, LastPageLoadEntry } from "@/global/types/backendTypes";
import { formatRelativeTime, formatTimestamp } from "@/helpers/timestamps";

const { t, te } = useI18n();

/** The label of a table of the overview, or its name for a table without one. */
function getTableLabel(table: string): string {
  const key = `debug.activity.tables.${table}`;
  return te(key) ? t(key) : table;
}

/** The device type, OS and browser, leaving out what the user agent did not tell. */
function describeDevice(pageLoad: LastPageLoadEntry): string {
  const typeKey = `debug.activity.deviceTypes.${pageLoad.device_type}`;
  const type = te(typeKey) ? t(typeKey) : (pageLoad.device_type ?? t("debug.activity.unknown"));
  return [type, pageLoad.os, pageLoad.browser].filter(Boolean).join(", ");
}

function formatScreen(pageLoad: LastPageLoadEntry): string {
  const pixelRatio = pageLoad.pixel_ratio.toLocaleString("de-DE", { maximumFractionDigits: 2 });
  return `${pageLoad.screen_width}×${pageLoad.screen_height}, ${pixelRatio}x`;
}

const entries = ref<DatabaseOverviewEntry[]>();
const pageLoads = ref<LastPageLoadEntry[]>();
/** When the overview was loaded, in milliseconds, so the ages do not change until it is reloaded. */
const loadedAt = ref(0);
const errorMessage = ref<string>();
const isLoading = ref(false);

/** The most recently changed first, empty tables (without a timestamp) last. */
const sortedEntries = computed(() =>
  entries.value
    ? [...entries.value].sort((a, b) => (b.last_updated_at ?? 0) - (a.last_updated_at ?? 0))
    : undefined,
);

async function load() {
  isLoading.value = true;
  errorMessage.value = undefined;
  try {
    [entries.value, pageLoads.value] = await Promise.all([
      getDatabaseOverview(),
      getLastPageLoads(),
    ]);
    loadedAt.value = Date.now();
  } catch (error) {
    entries.value = undefined;
    pageLoads.value = undefined;
    errorMessage.value =
      getErrorDetail(error) ?? t("debug.activity.loadFailed", { error: String(error) });
  } finally {
    isLoading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="flex flex-col gap-3">
    <div>
      <Button
        :label="t('common.refresh')"
        icon="pi pi-refresh"
        severity="secondary"
        :loading="isLoading"
        @click="load"
      />
    </div>
    <p v-if="errorMessage" class="text-red-600" data-testid="activity-error">
      {{ errorMessage }}
    </p>
    <template v-else-if="sortedEntries && pageLoads">
      <h2 class="font-bold">{{ t("debug.activity.users") }}</h2>
      <p v-if="pageLoads.length === 0" class="text-gray-500" data-testid="user-activity-empty">
        {{ t("debug.activity.noPageLoads") }}
      </p>
      <div v-else class="activity-table users" data-testid="user-activity">
        <table>
          <thead>
            <tr>
              <th>{{ t("debug.activity.columns.user") }}</th>
              <th>{{ t("debug.activity.columns.lastPageLoad") }}</th>
              <th>{{ t("debug.activity.columns.lastAssistantUse") }}</th>
              <th>{{ t("debug.activity.columns.device") }}</th>
              <th>{{ t("debug.activity.columns.window") }}</th>
              <th>{{ t("debug.activity.columns.screen") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pageLoad in pageLoads" :key="pageLoad.user_name">
              <td class="user font-medium">{{ pageLoad.user_name }}</td>
              <td class="time">
                {{ formatTimestamp(pageLoad.updated_at) }}
                <span class="text-gray-500"
                  >({{ formatRelativeTime(pageLoad.updated_at, loadedAt) }})</span
                >
              </td>
              <td class="assistant">
                <span class="sm:hidden text-gray-500">{{
                  `${t("debug.activity.columns.lastAssistantUse")}: `
                }}</span>
                <span v-if="pageLoad.last_assistant_use === null" class="text-gray-400">–</span>
                <template v-else>
                  {{ formatTimestamp(pageLoad.last_assistant_use.last_use) }}
                  <span class="text-gray-500"
                    >({{
                      formatRelativeTime(pageLoad.last_assistant_use.last_use, loadedAt)
                    }})</span
                  >, {{ pageLoad.last_assistant_use.client_name }}
                </template>
              </td>
              <!-- the full user agent tells more, e.g. the model of some Android phones -->
              <td class="device" :title="pageLoad.user_agent ?? undefined">
                {{ describeDevice(pageLoad) }}
              </td>
              <td class="size">
                <!-- on small screens the header is hidden, so the sizes get their own labels -->
                <span class="sm:hidden text-gray-500">{{
                  `${t("debug.activity.columns.window")}: `
                }}</span>{{ `${pageLoad.window_width}×${pageLoad.window_height}` }}
              </td>
              <td class="size">
                <span class="sm:hidden text-gray-500">{{
                  `${t("debug.activity.columns.screen")}: `
                }}</span>{{ formatScreen(pageLoad) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2 class="font-bold">{{ t("debug.activity.database") }}</h2>
      <div class="activity-table database" data-testid="database-activity">
        <table>
          <thead>
            <tr>
              <th>{{ t("debug.activity.columns.data") }}</th>
              <th>{{ t("debug.activity.columns.table") }}</th>
              <th class="number">{{ t("debug.activity.columns.count") }}</th>
              <th>{{ t("debug.activity.columns.lastUpdated") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in sortedEntries" :key="entry.table">
              <td>{{ getTableLabel(entry.table) }}</td>
              <td class="table-name font-mono">{{ entry.table }}</td>
              <td class="number">{{ entry.count.toLocaleString("de-DE") }}</td>
              <td class="updated">
                <!-- on small screens the header is hidden and this cell gets its own line -->
                <!-- the space is part of the expression: Vue drops a space between it and the end tag -->
                <span class="sm:hidden text-gray-500">{{
                  `${t("debug.activity.lastUpdated")} `
                }}</span>
                <span v-if="entry.last_updated_at === null" class="text-gray-400">–</span>
                <template v-else>
                  {{ formatTimestamp(entry.last_updated_at) }}
                  <span class="text-gray-500"
                    >({{ formatRelativeTime(entry.last_updated_at, loadedAt) }})</span
                  >
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.activity-table {
  overflow: auto;
  border: 1px solid var(--p-surface-300);
  background-color: var(--p-surface-0);
}

.activity-table table {
  border-collapse: collapse;
  font-size: 0.9rem;
}

.activity-table th {
  background-color: var(--p-surface-100);
  text-align: left;
}

.activity-table th,
.activity-table td {
  padding: 0.25rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-200);
  white-space: nowrap;
}

.activity-table .number {
  text-align: right;
}

/* the longest values wrap, so that the columns fit on more screens */
.users .assistant,
.users .device {
  white-space: normal;
}

/* small screens (below the `sm` breakpoint): each row gets a few lines instead of its columns */
@media (width < 40rem) {
  .activity-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .activity-table table,
  .activity-table tbody {
    display: block;
  }

  .activity-table tbody tr {
    display: grid;
    align-items: baseline;
    column-gap: 0.75rem;
    padding: 0.4rem 0.75rem;
    border-bottom: 1px solid var(--p-surface-200);
  }

  .activity-table td {
    padding: 0;
    border-bottom: none;
  }

  .database tbody tr {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .database .table-name {
    overflow-wrap: anywhere;
    white-space: normal;
    font-size: 0.8rem;
    color: var(--p-surface-500);
  }

  .database .updated {
    grid-column: 1 / -1;
    white-space: normal;
  }

  /* the user and the time in the first line, then the assistant, the device and the sizes */
  .users tbody tr {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .users .time {
    text-align: right;
    white-space: normal;
  }

  .users .assistant,
  .users .device,
  .users .size {
    grid-column: 1 / -1;
    white-space: normal;
  }
}
</style>
