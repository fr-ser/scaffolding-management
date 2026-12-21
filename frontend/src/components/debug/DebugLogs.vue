<script setup lang="ts">
import Button from "primevue/button";
import Checkbox from "primevue/checkbox";
import InputText from "primevue/inputtext";
import SelectButton from "primevue/selectbutton";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import {
  type LogFilter,
  type LogLevel,
  getErrorDetail,
  getLogs,
  getLogsUrl,
} from "@/backendClient";

const { t } = useI18n();

const levelOptions = computed<{ label: string; value: LogLevel | "all" }[]>(() => [
  { label: t("debug.logs.levels.all"), value: "all" },
  { label: t("debug.logs.levels.warn"), value: "warn" },
  { label: t("debug.logs.levels.error"), value: "error" },
]);

const level = ref<LogLevel | "all">("all");
const grep = ref("");
const exclude = ref("");
// number fields as text: empty means no limit
const context = ref("");
const tail = ref("30");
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
    errorMessage.value =
      getErrorDetail(error) ?? t("debug.logs.loadFailed", { error: String(error) });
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
  return t("debug.logs.lineCount", lineCount.value);
});

const downloadUrl = computed(() =>
  getLogsUrl(searchedFilter.value ?? getFormFilter(), { download: true }),
);
</script>

<template>
  <div class="flex flex-col gap-3">
    <form class="flex flex-col gap-3" @submit.prevent="search">
      <!-- the application and the cron log combined, with the lines of the cron log tagged [cron] -->
      <!-- a quick filter: choosing a level searches right away -->
      <div class="flex flex-col gap-1">
        <span id="logs-level-label">{{ t("debug.logs.level") }}</span>
        <!-- the buttons hide their overflow, so on phones they shrank below their label -->
        <SelectButton
          v-model="level"
          :options="levelOptions"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
          ariaLabelledby="logs-level-label"
          :pt="{ pcToggleButton: { root: { class: 'min-w-min' } } }"
          data-testid="logs-level"
          @change="search"
        />
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="flex flex-col gap-1">
          <label for="logs-grep">{{ t("debug.logs.grep") }}</label>
          <InputText id="logs-grep" v-model="grep" :placeholder="t('debug.logs.grepPlaceholder')" />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-exclude">{{ t("debug.logs.exclude") }}</label>
          <InputText
            id="logs-exclude"
            v-model="exclude"
            :placeholder="t('debug.logs.excludePlaceholder')"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-context">{{ t("debug.logs.context") }}</label>
          <InputText
            id="logs-context"
            v-model="context"
            type="number"
            min="0"
            inputmode="numeric"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label for="logs-tail">{{ t("debug.logs.tail") }}</label>
          <InputText
            id="logs-tail"
            v-model="tail"
            type="number"
            min="1"
            inputmode="numeric"
            aria-describedby="logs-tail-hint"
          />
          <small id="logs-tail-hint" class="text-gray-500">{{ t("debug.logs.tailHint") }}</small>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Checkbox inputId="logs-ignore-case" v-model="ignoreCase" binary />
        <label for="logs-ignore-case">{{ t("debug.logs.ignoreCase") }}</label>
      </div>
      <div class="flex gap-2">
        <Button
          type="submit"
          :label="t('debug.logs.search')"
          icon="pi pi-search"
          :loading="isLoading"
        />
        <Button
          as="a"
          :href="downloadUrl"
          :label="t('debug.logs.download')"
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
