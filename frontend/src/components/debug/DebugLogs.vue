<script setup lang="ts">
import Button from "primevue/button";
import Checkbox from "primevue/checkbox";
import InputText from "primevue/inputtext";
import RadioButton from "primevue/radiobutton";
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
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <fieldset class="flex flex-col gap-1 sm:col-span-2">
          <legend class="mb-1">Log</legend>
          <div class="flex gap-4">
            <div
              v-for="option in sourceOptions"
              :key="option.value"
              class="flex items-center gap-2"
            >
              <RadioButton
                :inputId="`logs-source-${option.value}`"
                v-model="source"
                name="logs-source"
                :value="option.value"
              />
              <label :for="`logs-source-${option.value}`">{{ option.label }}</label>
            </div>
          </div>
        </fieldset>
        <fieldset class="flex flex-col gap-1 sm:col-span-2">
          <legend class="mb-1">Level</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-2">
            <div v-for="option in levelOptions" :key="option.value" class="flex items-center gap-2">
              <RadioButton
                :inputId="`logs-level-${option.value}`"
                v-model="level"
                name="logs-level"
                :value="option.value"
              />
              <label :for="`logs-level-${option.value}`">{{ option.label }}</label>
            </div>
          </div>
        </fieldset>
        <div class="flex flex-col gap-1">
          <label for="logs-grep">Regex-Filter</label>
          <InputText id="logs-grep" v-model="grep" placeholder="z.B. GET|POST" />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-exclude">Regex-Ausschluss</label>
          <InputText id="logs-exclude" v-model="exclude" placeholder="z.B. /api/health" />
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
          <label for="logs-tail">Letzte Zeilen (leer = alle)</label>
          <InputText id="logs-tail" v-model="tail" type="number" min="0" inputmode="numeric" />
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
