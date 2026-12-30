<script setup lang="ts">
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import ProgressSpinner from "primevue/progressspinner";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { getDocumentsByOrder } from "@/backendClient";
import { type AnyDocument, getDocumentType } from "@/helpers/documents";
import { getDocumentViewPath } from "@/helpers/routes";

const props = defineProps<{
  id: string | number;
}>();

const { t } = useI18n();
const visible = ref(false);
const documents = ref<AnyDocument[]>([]);
const isLoading = ref<boolean>(false);

async function buttonDocumentFunction() {
  visible.value = true;
  isLoading.value = true;

  documents.value = await getDocumentsByOrder(props.id as string);

  isLoading.value = false;
}
</script>

<template>
  <div class="font-bold my-2">{{ t("orders.documents.title") }}</div>
  <div class="flex flex-row gap-4">
    <Button
      @click="buttonDocumentFunction"
      :label="t('orders.documents.show')"
      severity="secondary"
      outlined
      size="small"
    />
  </div>
  <Dialog
    class="w-full sm:w-4/6"
    v-model:visible="visible"
    modal
    :header="t('orders.documents.dialogHeader')"
  >
    <div v-if="isLoading" class="flex justify-center">
      <ProgressSpinner />
    </div>
    {{ documents.length === 0 ? t("orders.documents.none") : null }}
    <router-link
      :to="getDocumentViewPath(getDocumentType(document), document.id)"
      v-for="document in documents"
      :key="document.id"
    >
      <div class="border border-slate-300 hover:border-primary ps-4 py-1">{{ document.id }}</div>
    </router-link>
  </Dialog>
</template>
