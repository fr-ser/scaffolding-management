<script setup lang="ts">
import Button from "primevue/button";
import Checkbox from "primevue/checkbox";
import InputText from "primevue/inputtext";
import SelectButton from "primevue/selectbutton";
import { computed, ref } from "vue";

import {
  type LogFilter,
  type LogLevel,
  type LogSource,
  getErrorDetail,
  getLogs,
  getLogsUrl,
} from "@/backendClient";

const sourceOptions: { label: string; value: LogSource }[] = [
  { label: "App", value: "app" },
  { label: "Cron", value: "cron" },
];

const levelOptions: { label: string; value: LogLevel | "all" }[] = [
  { label: "Alle", value: "all" },
  { label: "Warnungen und Fehler", value: "warn" },
  { label: "Nur Fehler", value: "error" },
];

const source = ref<LogSource>("app");
const level = ref<LogLevel | "all">("all");
const grep = ref("");
const exclude = ref("");
// number fields as text: empty means no limit
const context = ref("");
const tail = ref("500");
const ignoreCase = ref(true);

/** Typing does not search: only the last searched filter is used. */
const searchedFilter = ref<LogFilter>();
const logs = ref<string>();
const errorMessage = ref<string>();
const isLoading = ref(false);

function toNumber(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : undefined;
}

function getFormFilter(): LogFilter {
  return {
    source: source.value,
    level: level.value === "all" ? undefined : level.value,
    grep: grep.value || undefined,
    exclude: exclude.value || undefined,
    ignoreCase: ignoreCase.value,
    context: toNumber(context.value),
    tail: toNumber(tail.value),
  };
}

async function search() {
  // searching again with the same filter fetches new log lines
  const filter = getFormFilter();
  searchedFilter.value = filter;
  isLoading.value = true;
  errorMessage.value = undefined;
  try {
    logs.value = await getLogs(filter);
  } catch (error) {
    logs.value = undefined;
    errorMessage.value = getErrorDetail(error) ?? `Die Logs konnten nicht geladen werden: ${error}`;
  } finally {
    isLoading.value = false;
  }
}

const lineCount = computed(() => {
  if (logs.value === undefined) return undefined;
  // every line ends with a line break
  return logs.value === "" ? 0 : logs.value.replace(/\n$/, "").split("\n").length;
});

const lineCountLabel = computed(() => {
  if (lineCount.value === undefined) return "";
  if (lineCount.value === 0) return "Keine Treffer";
  return lineCount.value === 1 ? "1 Zeile" : `${lineCount.value} Zeilen`;
});

const downloadUrl = computed(() =>
  getLogsUrl(searchedFilter.value ?? getFormFilter(), { download: true }),
);
</script>

<template>
  <div class="flex flex-col gap-3">
    <form class="flex flex-col gap-3" @submit.prevent="search">
      <!-- quick filters: choosing a log or a level searches right away -->
      <div class="flex flex-col gap-1">
        <span id="logs-source-label">Log</span>
        <SelectButton
          v-model="source"
          :options="sourceOptions"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          ariaLabelledby="logs-source-label"
          data-testid="logs-source"
          @change="search"
        />
      </div>
      <div class="flex flex-col gap-1">
        <span id="logs-level-label">Level</span>
        <SelectButton
          v-model="level"
          :options="levelOptions"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          ariaLabelledby="logs-level-label"
          data-testid="logs-level"
          @change="search"
        />
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="flex flex-col gap-1">
          <label for="logs-grep">Filter (Regex)</label>
          <InputText id="logs-grep" v-model="grep" placeholder="z.B. POST|Dropbox" />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-exclude">Ausschließen (Regex)</label>
          <InputText id="logs-exclude" v-model="exclude" placeholder="z.B. GET /api" />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-context">Kontextzeilen</label>
          <InputText
            id="logs-context"
            v-model="context"
            type="number"
            min="0"
            inputmode="numeric"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-tail">Letzte Zeilen</label>
          <InputText
            id="logs-tail"
            v-model="tail"
            type="number"
            min="1"
            inputmode="numeric"
            aria-describedby="logs-tail-hint"
          />
          <small id="logs-tail-hint" class="text-gray-500">Leer lassen für alle Zeilen</small>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Checkbox inputId="logs-ignore-case" v-model="ignoreCase" binary />
        <label for="logs-ignore-case">Groß-/Kleinschreibung ignorieren</label>
      </div>
      <div class="flex gap-2">
        <Button type="submit" label="Suchen" icon="pi pi-search" :loading="isLoading" />
        <Button
          as="a"
          :href="downloadUrl"
          label="Herunterladen"
          icon="pi pi-download"
          severity="secondary"
          data-testid="logs-download"
        />
      </div>
    </form>
    <p v-if="errorMessage" class="text-red-600" data-testid="logs-error">{{ errorMessage }}</p>
    <template v-else-if="logs !== undefined">
      <p data-testid="logs-line-count">{{ lineCountLabel }}</p>
      <pre v-if="logs" class="logs-output" data-testid="logs-output">{{ logs }}</pre>
    </template>
  </div>
</template>

<style scoped>
.logs-output {
  max-height: 70vh;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: monospace;
  font-size: 0.8rem;
  padding: 0.5rem;
  background-color: var(--p-surface-0);
  border: 1px solid var(--p-surface-300);
}
</style>
