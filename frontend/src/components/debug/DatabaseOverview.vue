<script setup lang="ts">
import Button from "primevue/button";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import { getDatabaseOverview, getErrorDetail } from "@/backendClient";
import type { DatabaseOverviewEntry } from "@/global/types/backendTypes";
import { formatRelativeTime, formatTimestamp } from "@/helpers/timestamps";

const { t, te } = useI18n();

/** The label of a table of the overview, or its name for a table without one. */
function getTableLabel(table: string): string {
  const key = `debug.database.tables.${table}`;
  return te(key) ? t(key) : table;
}

const entries = ref<DatabaseOverviewEntry[]>();
/** When the overview was loaded, in milliseconds, so the ages do not change until it is reloaded. */
const loadedAt = ref(0);
const errorMessage = ref<string>();
const isLoading = ref(false);

/** The most recently created first, empty tables (without a timestamp) last. */
const sortedEntries = computed(() =>
  entries.value
    ? [...entries.value].sort((a, b) => (b.last_created_at ?? 0) - (a.last_created_at ?? 0))
    : undefined,
);

async function load() {
  isLoading.value = true;
  errorMessage.value = undefined;
  try {
    entries.value = await getDatabaseOverview();
    loadedAt.value = Date.now();
  } catch (error) {
    entries.value = undefined;
    errorMessage.value =
      getErrorDetail(error) ?? t("debug.database.loadFailed", { error: String(error) });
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
    <p v-if="errorMessage" class="text-red-600" data-testid="database-overview-error">
      {{ errorMessage }}
    </p>
    <div v-else-if="sortedEntries" class="database-overview" data-testid="database-overview">
      <table>
        <thead>
          <tr>
            <th>{{ t("debug.database.columns.data") }}</th>
            <th>{{ t("debug.database.columns.table") }}</th>
            <th class="number">{{ t("debug.database.columns.count") }}</th>
            <th>{{ t("debug.database.columns.lastCreated") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in sortedEntries" :key="entry.table">
            <td>{{ getTableLabel(entry.table) }}</td>
            <td class="table-name font-mono">{{ entry.table }}</td>
            <td class="number">{{ entry.count.toLocaleString("de-DE") }}</td>
            <td class="created">
              <!-- on small screens the header is hidden and this cell gets its own line -->
              <!-- the space is part of the expression: Vue drops a space between it and the end tag -->
              <span class="sm:hidden text-gray-500">{{
                `${t("debug.database.lastCreated")} `
              }}</span>
              <span v-if="entry.last_created_at === null" class="text-gray-400">–</span>
              <template v-else>
                {{ formatTimestamp(entry.last_created_at) }}
                <span class="text-gray-500"
                  >({{ formatRelativeTime(entry.last_created_at, loadedAt) }})</span
                >
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.database-overview {
  overflow: auto;
  border: 1px solid var(--p-surface-300);
  background-color: var(--p-surface-0);
}

.database-overview table {
  border-collapse: collapse;
  font-size: 0.9rem;
}

.database-overview th {
  background-color: var(--p-surface-100);
  text-align: left;
}

.database-overview th,
.database-overview td {
  padding: 0.25rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-200);
  white-space: nowrap;
}

.database-overview .number {
  text-align: right;
}

/* small screens (below the `sm` breakpoint): each entry gets two lines instead of four columns */
@media (width < 40rem) {
  .database-overview thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .database-overview table,
  .database-overview tbody {
    display: block;
  }

  .database-overview tbody tr {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: baseline;
    column-gap: 0.75rem;
    padding: 0.4rem 0.75rem;
    border-bottom: 1px solid var(--p-surface-200);
  }

  .database-overview td {
    padding: 0;
    border-bottom: none;
  }

  .database-overview .table-name {
    overflow-wrap: anywhere;
    white-space: normal;
    font-size: 0.8rem;
    color: var(--p-surface-500);
  }

  .database-overview .created {
    grid-column: 1 / -1;
    white-space: normal;
  }
}
</style>
