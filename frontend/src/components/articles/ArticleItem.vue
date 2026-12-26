<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import FloatLabel from "primevue/floatlabel";
import InputNumber from "primevue/inputnumber";
import InputText from "primevue/inputtext";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { createArticle, deleteArticle, updateArticle } from "@/backendClient";
import UnitSelect from "@/components/common/UnitSelect.vue";
import { useArticleValidation } from "@/composables/useArticleLogic";
import useConfirmations from "@/composables/useConfirmations";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import useUnsavedChanges from "@/composables/useUnsavedChanges";
import type { Article } from "@/global/types/entities";
import { getEnumOptions } from "@/i18n/enums";

const emit = defineEmits<{
  reloadArticleView: [];
  unsavedChanges: [hasUnsavedChanges: boolean];
}>();

const props = defineProps<{
  article: Article;
  isNew?: boolean;
}>();

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();

const editableArticle = ref(props.article);
// until the list is reloaded, saving a just created article again must update it
const isNewArticle = ref(props.isNew);

const validation = useArticleValidation();

const { isRunning: isSaving, run: onClickSave } = useExclusiveAction(saveArticle);

const { hasUnsavedChanges, markSaved } = useUnsavedChanges({
  getValues: () => {
    const { kind, title, description, unit, price } = editableArticle.value;
    return { kind, title, description, unit, price };
  },
  isSaving,
});
// sync, so that the list knows it before it is reloaded
watch(hasUnsavedChanges, (value) => emit("unsavedChanges", value), { flush: "sync" });

async function saveArticle() {
  const payload = validation.validateAndCleanPayload(editableArticle.value);
  if (!payload) return;

  if (isNewArticle.value) {
    // The placeholder article also holds frontend state (e.g. isNew), which the backend rejects.
    const { kind, title, description, unit, price } = payload;
    editableArticle.value = await createArticle({ kind, title, description, unit, price });
    isNewArticle.value = false;
    markSaved();
    notifications.showNotification(t("articles.created"));
    emit("reloadArticleView");
  } else {
    await updateArticle(`${payload.id}`, payload);
    markSaved();
    notifications.showNotification(t("common.changesSaved"));
  }
}

async function onClickDelete() {
  const confirmationResult = await confirm.showConfirmation(t("articles.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteArticle(`${editableArticle.value.id}`);
    markSaved();
    emit("reloadArticleView");
    notifications.showNotification(t("articles.deleted"));
  } catch {
    notifications.showNotification(t("articles.deleteFailed"), "error");
  }
}
</script>

<template>
  <Card>
    <template #content>
      <div v-if="isNewArticle" class="flex justify-center mb-3 py-1.5 bg-green-100">
        {{ t("articles.new") }}
      </div>
      <form class="flex flex-row flex-wrap gap-x-3 gap-y-6 pt-4">
        <div class="min-w-72 grow flex flex-col gap-6">
          <FloatLabel>
            <InputText id="titel" v-model="editableArticle.title" class="w-full" />
            <label for="titel">{{ t("common.title") }}</label>
          </FloatLabel>
          <FloatLabel>
            <Textarea
              id="text"
              v-model="editableArticle.description"
              class="w-full"
              autoResize
              rows="7"
              cols="30"
            />
            <label for="text">{{ t("common.itemDescription") }}</label>
          </FloatLabel>
        </div>
        <div class="grow md:grow-0 min-w-72 flex flex-col flex-wrap justify-end gap-6">
          <FloatLabel>
            <Select
              v-model="editableArticle.kind"
              :options="getEnumOptions('articleKind')"
              optionLabel="label"
              optionValue="value"
              class="w-full"
              id="article-kind"
              data-testid="article-kind-dropdown"
            />
            <label for="article-kind">{{ t("articles.kind") }}</label>
          </FloatLabel>
          <FloatLabel>
            <UnitSelect inputId="unit" v-model="editableArticle.unit" />
            <label for="unit">{{ t("common.unit") }}</label>
          </FloatLabel>
          <FloatLabel class="grow">
            <InputNumber
              locale="de-DE"
              :minFractionDigits="0"
              :maxFractionDigits="10"
              class="w-full"
              inputId="price"
              v-model="editableArticle.price"
              :inputProps="{ inputmode: 'decimal' }"
              data-testid="price-input"
            />
            <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
            <label for="price">{{ t("common.price") }}</label>
          </FloatLabel>
          <div class="flex flex-row flex-wrap justify-end">
            <Button
              @click="onClickDelete"
              v-if="!isNewArticle"
              icon="pi pi-times"
              severity="danger"
              text
              rounded
              :aria-label="t('articles.deleteAriaLabel')"
              data-testid="article-delete-button"
            />
            <Button
              @click="onClickSave"
              :loading="isSaving"
              icon="pi pi-save"
              text
              rounded
              :aria-label="t('articles.saveAriaLabel')"
              data-testid="article-save-button"
            />
          </div>
        </div>
      </form>
    </template>
  </Card>
</template>
