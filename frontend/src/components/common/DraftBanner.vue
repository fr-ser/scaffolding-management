<script setup lang="ts">
import Button from "primevue/button";
import { useI18n } from "vue-i18n";

import type useDraft from "@/composables/useDraft";
import { formatTimestamp } from "@/helpers/timestamps";

defineProps<{ draft: ReturnType<typeof useDraft> }>();

const { t } = useI18n();
</script>

<template>
  <div
    v-if="draft.availableDraft.value"
    role="status"
    class="my-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm"
    data-testid="draft-banner"
  >
    <!-- the label is user input, which can be a long word -->
    <div class="min-w-0 wrap-anywhere">
      <div class="line-clamp-2">
        {{
          t("drafts.available", {
            time: formatTimestamp(draft.availableDraft.value.savedAt / 1000),
          })
        }}
        <span class="font-semibold">{{ draft.availableDraft.value.label }}</span>
      </div>
      <div class="text-slate-600">{{ t("drafts.overwriteHint") }}</div>
    </div>
    <div class="flex shrink-0 gap-2">
      <Button
        @click="draft.continueDraft"
        :loading="draft.isRestoring.value"
        :label="t('drafts.continue')"
        size="small"
      />
      <Button
        @click="draft.discardDraft"
        :disabled="draft.isRestoring.value"
        :label="t('drafts.discard')"
        severity="secondary"
        outlined
        size="small"
      />
    </div>
  </div>
</template>
