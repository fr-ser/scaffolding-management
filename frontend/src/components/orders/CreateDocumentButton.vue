<script setup lang="ts">
import Button from "primevue/button";
import Toast from "primevue/toast";
import { useToast } from "primevue/usetoast";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { createDocumentBySubOrder, isAppErrorCode } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { getDocumentListPath, getDocumentViewPath } from "@/helpers/routes";

const props = defineProps<{
  id: number;
  kind: DocumentKind;
  hasExistingDocument?: boolean;
}>();
const emit = defineEmits<{ created: [] }>();
const { t } = useI18n();
const confirm = useConfirmations();
const toast = useToast();
const notifications = useNotifications();

const toastGroup = ref(`document-creation-${props.kind}-${props.id}`);

const documentLink = ref(getDocumentListPath());
const hasCreatedDocument = ref(false);
const isSingleDocumentKind = computed(
  () => props.kind === DocumentKind.invoice || props.kind === DocumentKind.overdueNotice,
);
const isCreateDisabled = computed(
  () => isSingleDocumentKind.value && (props.hasExistingDocument || hasCreatedDocument.value),
);
const alreadyExistsMessageKeys = {
  [DocumentKind.offer]: "subOrders.createDocument.alreadyExists.offer",
  [DocumentKind.invoice]: "subOrders.createDocument.alreadyExists.invoice",
  [DocumentKind.overdueNotice]: "subOrders.createDocument.alreadyExists.overdueNotice",
  [DocumentKind.creditNote]: "subOrders.createDocument.alreadyExists.creditNote",
} as const;
const alreadyExistsMessage = computed(() => t(alreadyExistsMessageKeys[props.kind]));
const createButtonTooltip = computed(() =>
  isCreateDisabled.value ? alreadyExistsMessage.value : undefined,
);

async function confirmCreateDocument() {
  const confirmationResult = await confirm.showConfirmation(
    t("subOrders.createDocument.confirmation"),
  );
  if (!confirmationResult) return;

  try {
    const newDocument = await createDocumentBySubOrder(props.id, props.kind);
    documentLink.value = getDocumentViewPath(props.kind, newDocument.id);
    hasCreatedDocument.value = true;
    toast.add({ severity: "success", group: toastGroup.value, life: 5000 });
    emit("created");
  } catch (error) {
    const validationMessage = getEInvoiceValidationMessage(error);
    if (validationMessage) {
      notifications.showNotification(validationMessage, "error");
    } else if (isAppErrorCode(error, ErrorCode.DUPLICATE_DOCUMENT)) {
      hasCreatedDocument.value = true;
      notifications.showNotification(alreadyExistsMessage.value, "error");
    } else {
      throw error;
    }
  }
}
</script>

<template>
  <Toast :group="toastGroup">
    <template #message>
      <span> {{ t("subOrders.createDocument.created") }} </span>
      <router-link :key="documentLink" :to="documentLink">
        <Button :label="t('subOrders.createDocument.link')" link />
      </router-link>
    </template>
  </Toast>

  <span
    v-tooltip.top="createButtonTooltip"
    class="inline-flex"
    data-testid="create-document-tooltip-wrapper"
  >
    <Button
      @click="confirmCreateDocument"
      :disabled="isCreateDisabled"
      :label="t('subOrders.createDocument.button')"
      data-testid="create-document-button"
      outlined
      size="small"
    />
  </span>
</template>
