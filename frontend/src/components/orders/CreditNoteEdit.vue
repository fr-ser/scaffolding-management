<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import MultiSelect from "primevue/multiselect";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { onActivated, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import {
  createCreditNote,
  deleteSubOrder,
  getDocumentsByOrder,
  isAppErrorCode,
  updateCreditNote,
} from "@/backendClient";
import DraftBanner from "@/components/common/DraftBanner.vue";
import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import useConfirmations from "@/composables/useConfirmations";
import useDraft from "@/composables/useDraft";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import { useCreditNoteValidation } from "@/composables/useOrderLogic";
import useUnsavedChanges from "@/composables/useUnsavedChanges";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { CreditNoteItemCreate } from "@/global/types/dataEditTypes";
import type { CreditNote, InvoiceDocument, Order } from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { getSubOrderDraftLabel, hasSubOrderContent } from "@/helpers/subOrderDraft";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";
import { useUserStore } from "@/store";

const props = defineProps<{
  existingCreditNote?: CreditNote;
  order: Order;
  isReverseVat?: boolean;
}>();

const finalExistingSubOrder = ref(props.existingCreditNote);

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();
const userStore = useUserStore();

const status = ref(finalExistingSubOrder.value?.status || PaymentStatus.initial);
const description = ref(finalExistingSubOrder.value?.description || "");
const creditNoteItemsArray = ref<CreditNoteItemCreate[]>(
  finalExistingSubOrder.value?.items?.map((item) => ({
    ...item,
    price: item.price != null ? Math.abs(item.price) : item.price,
  })) || [],
);
const creditDate = ref<Date>(
  finalExistingSubOrder.value ? parseISO(finalExistingSubOrder.value.credit_date) : new Date(),
);

const invoiceDocuments = ref<InvoiceDocument[]>([]);
const selectedInvoiceDocumentIds = ref<string[]>(
  finalExistingSubOrder.value?.referenced_invoice_document_ids || [],
);
async function loadInvoiceDocuments() {
  const docs = await getDocumentsByOrder(props.order.id, {
    kind: DocumentKind.invoice,
    withItems: false,
  });
  invoiceDocuments.value = docs as InvoiceDocument[];
}
onMounted(loadInvoiceDocuments);
// The grouped tabs keep the form while another one is shown, where an invoice document can be created.
let wasActivated = false;
onActivated(() => {
  // the first time comes with the mount
  if (wasActivated) return loadInvoiceDocuments();
  wasActivated = true;
});

async function onDeleteCreditNote() {
  const confirmationResult = await confirm.showConfirmation(t("creditNotes.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteSubOrder(finalExistingSubOrder.value!.id, DocumentKind.creditNote);
    markSaved();
    notifications.showNotification(t("creditNotes.deleted"));
    emit("deleted");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
      notifications.showNotification(t("creditNotes.deleteHasDocuments"), "error");
    } else {
      notifications.showNotification(t("creditNotes.deleteFailed"), "error");
    }
  }
}

const validation = useCreditNoteValidation();

const { isRunning: isSaving, run: onSaveCreditNote } = useExclusiveAction(saveCreditNote);

function getFormValues() {
  return {
    status: status.value,
    description: description.value,
    credit_date: creditDate.value,
    referenced_invoice_document_ids: selectedInvoiceDocumentIds.value,
    items: creditNoteItemsArray.value,
  };
}

const mayEdit = () => userStore.permissions.includes(UserPermissions.SUB_ORDERS_EDIT);
const draft = useDraft({
  type: "creditNote",
  orderId: props.order.id,
  isNew: () => !finalExistingSubOrder.value,
  mayCreate: mayEdit,
  getValues: getFormValues,
  hasContent: hasSubOrderContent,
  getLabel: (values) => getSubOrderDraftLabel(values, props.order),
  async restore(values) {
    await loadInvoiceDocuments();
    status.value = values.status;
    description.value = values.description;
    creditDate.value = values.credit_date;
    creditNoteItemsArray.value = values.items;
    // a document deleted in the meantime could not be deselected
    selectedInvoiceDocumentIds.value = values.referenced_invoice_document_ids.filter((id) =>
      invoiceDocuments.value.some((document) => document.id === id),
    );
  },
});
const { markSaved } = useUnsavedChanges({
  getValues: getFormValues,
  isSaving,
  isTracked: mayEdit,
  draft,
});

async function saveCreditNote() {
  const validated = validation.validateAndCleanPayload({
    order_id: props.order.id,
    status: status.value,
    description: description.value,
    credit_date: creditDate.value ? formatDateToIsoString(creditDate.value) : "",
    items: [...creditNoteItemsArray.value],
    referenced_invoice_document_ids: selectedInvoiceDocumentIds.value,
  });
  if (!validated) return;

  const payload = {
    ...validated,
    items: validated.items.map((item) => ({
      ...item,
      price: item.price != null ? -Math.abs(item.price) : item.price,
    })),
  };

  let savedCreditNote;
  try {
    savedCreditNote =
      finalExistingSubOrder.value != null
        ? await updateCreditNote(finalExistingSubOrder.value.id, payload)
        : await createCreditNote(payload);
  } catch (error) {
    notifications.showNotification(
      getEInvoiceValidationMessage(error) || t("creditNotes.saveFailed"),
      "error",
    );
    return;
  }
  markSaved();
  if (finalExistingSubOrder.value != null) {
    notifications.showNotification(t("creditNotes.updated"));
    emit("saved", finalExistingSubOrder.value.id);
  } else {
    notifications.showNotification(t("creditNotes.created"));
    finalExistingSubOrder.value = savedCreditNote;
    emit("saved", savedCreditNote.id);
  }
}

function onUpdatePositions(positions: CreditNoteItemCreate[]) {
  creditNoteItemsArray.value = positions;
}
</script>

<template>
  <DraftBanner :draft="draft" />
  <div class="flex flex-row flex-wrap gap-y-2 gap-x-8 sm:justify-end">
    <CreateDocumentButton
      v-if="finalExistingSubOrder"
      :kind="DocumentKind.creditNote"
      :id="finalExistingSubOrder.id"
    />
    <div class="grow" />
    <Button
      v-if="finalExistingSubOrder"
      @click="onDeleteCreditNote"
      :label="t('creditNotes.delete')"
      severity="danger"
      text
      raised
    />
    <Button
      @click="onSaveCreditNote"
      :loading="isSaving"
      :label="t('creditNotes.save')"
      text
      raised
    />
  </div>
  <div class="flex flex-row flex-wrap gap-8 pt-10">
    <section
      class="flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
    >
      <FloatLabel>
        <DatePicker
          id="credit-date-input"
          v-model="creditDate"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label for="credit-date-input">{{ t("creditNotes.fields.creditDate") }}</label>
      </FloatLabel>
      <FloatLabel class="min-w-32">
        <Select
          id="credit-note-status"
          v-model="status"
          :options="getEnumOptions('paymentStatus')"
          optionLabel="label"
          optionValue="value"
          class="w-full"
        />
        <label for="credit-note-status">{{ t("common.statusWithColon") }}</label>
      </FloatLabel>
    </section>
  </div>
  <FloatLabel class="mt-8">
    <Textarea id="description" v-model="description" class="w-full" autoResize rows="2" cols="30" />
    <label for="description">{{ t("subOrders.description") }}</label>
  </FloatLabel>

  <Divider />

  <div v-if="invoiceDocuments.length > 0" class="mt-6 mb-6">
    <FloatLabel>
      <MultiSelect
        id="referenced-invoices"
        v-model="selectedInvoiceDocumentIds"
        :options="invoiceDocuments"
        optionLabel="id"
        optionValue="id"
        class="w-full"
        display="chip"
        :showToggleAll="false"
      />
      <label for="referenced-invoices">{{ t("creditNotes.fields.referencedInvoices") }}</label>
    </FloatLabel>
  </div>

  <SubOrderPositions
    :is-reverse-vat="isReverseVat"
    :vat-date="creditDate || new Date()"
    :sub-order-positions="creditNoteItemsArray"
    @update-positions="onUpdatePositions"
    :has-automatic-rental-note="false"
    :negate="true"
  />
</template>
