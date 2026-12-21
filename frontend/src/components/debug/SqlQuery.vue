<script setup lang="ts">
import Button from "primevue/button";
import Textarea from "primevue/textarea";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorDetail, runSqlQuery } from "@/backendClient";
import type { SqlQueryResult } from "@/global/types/backendTypes";

const { t } = useI18n();
const sql = ref("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
const result = ref<SqlQueryResult>();
const errorMessage = ref<string>();
const isLoading = ref(false);

const canRun = computed(() => sql.value.trim() !== "" && !isLoading.value);

async function run() {
  if (!canRun.value) return;
  isLoading.value = true;
  errorMessage.value = undefined;
  try {
    result.value = await runSqlQuery(sql.value);
  } catch (error) {
    result.value = undefined;
    errorMessage.value = getErrorDetail(error) ?? t("debug.sql.failed", { error: String(error) });
  } finally {
    isLoading.value = false;
  }
}

const rowCountLabel = computed(() => {
  if (result.value === undefined) return "";
  const label = t("debug.rowCount", result.value.rows.length);
  return result.value.truncated ? t("debug.sql.truncated", { rows: label }) : label;
});
</script>

<template>
  <div class="flex flex-col gap-3">
    <form class="flex flex-col gap-3" @submit.prevent="run">
      <div class="flex flex-col gap-1">
        <label for="sql-query">{{ t("debug.sql.label") }}</label>
        <Textarea
          id="sql-query"
          v-model="sql"
          class="sql-input"
          rows="6"
          spellcheck="false"
          @keydown.ctrl.enter.prevent="run"
          @keydown.meta.enter.prevent="run"
        />
      </div>
      <div class="flex items-center gap-3">
        <Button
          class="shrink-0"
          type="submit"
          :label="t('debug.sql.run')"
          icon="pi pi-play"
          :loading="isLoading"
          :disabled="!canRun"
        />
        <span class="text-sm text-gray-500">{{ t("debug.sql.shortcut") }}</span>
      </div>
    </form>
    <p v-if="errorMessage" class="text-red-600" data-testid="sql-error">{{ errorMessage }}</p>
    <template v-else-if="result">
      <p data-testid="sql-row-count">{{ rowCountLabel }}</p>
      <div class="sql-result" data-testid="sql-result">
        <!-- index keys: the results have no ids and never reorder -->
        <table>
          <thead>
            <tr>
              <th v-for="(column, index) in result.columns" :key="index">{{ column }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in result.rows" :key="rowIndex">
              <td v-for="(value, columnIndex) in row" :key="columnIndex">
                <span v-if="value === null" class="text-gray-400">NULL</span>
                <template v-else>{{ value }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.sql-input {
  resize: vertical;
  font-family: monospace;
  font-size: 0.85rem;
}

.sql-result {
  max-height: 70vh;
  overflow: auto;
  border: 1px solid var(--p-surface-300);
  background-color: var(--p-surface-0);
}

.sql-result table {
  border-collapse: collapse;
  font-family: monospace;
  font-size: 0.8rem;
}

.sql-result th {
  position: sticky;
  top: 0;
  background-color: var(--p-surface-100);
  text-align: left;
}

.sql-result th,
.sql-result td {
  padding: 0.25rem 0.5rem;
  border-bottom: 1px solid var(--p-surface-200);
  white-space: pre;
  vertical-align: top;
}
</style>
