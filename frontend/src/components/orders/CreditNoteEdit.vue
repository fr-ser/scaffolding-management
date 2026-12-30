<script setup lang="ts">
import { parseISO } from "date-fns";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import MultiSelect from "primevue/multiselect";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { onActivated, onMounted, ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import { createCreditNote, getDocumentsByOrder, updateCreditNote } from "@/backendClient";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import SubOrderToolbar from "@/components/orders/SubOrderToolbar.vue";
import { useCreditNoteValidation } from "@/composables/useOrderLogic";
import useSubOrderForm from "@/composables/useSubOrderForm";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import type { CreditNoteItemCreate } from "@/global/types/dataEditTypes";
import type { CreditNote, InvoiceDocument, Order } from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";

const props = defineProps<{
  existingCreditNote?: CreditNote;
  order: Order;
  isReverseVat?: boolean;
}>();

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
// several sub-orders can be on the page, so the plain names would not be unique
const formId = useId();

const status = ref(props.existingCreditNote?.status || PaymentStatus.initial);
const description = ref(props.existingCreditNote?.description || "");
const creditNoteItemsArray = ref<CreditNoteItemCreate[]>(
  props.existingCreditNote?.items?.map((item) => ({
    ...item,
    price: item.price != null ? Math.abs(item.price) : item.price,
  })) || [],
);
const creditDate = ref<Date>(
  props.existingCreditNote ? parseISO(props.existingCreditNote.credit_date) : new Date(),
);

const invoiceDocuments = ref<InvoiceDocument[]>([]);
const selectedInvoiceDocumentIds = ref<string[]>(
  props.existingCreditNote?.referenced_invoice_document_ids || [],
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

const validation = useCreditNoteValidation();

function getFormValues() {
  return {
    status: status.value,
    description: description.value,
    credit_date: creditDate.value,
    referenced_invoice_document_ids: selectedInvoiceDocumentIds.value,
    items: creditNoteItemsArray.value,
  };
}

function getPayload() {
  const validated = validation.validateAndCleanPayload({
    order_id: props.order.id,
    status: status.value,
    description: description.value,
    credit_date: creditDate.value ? formatDateToIsoString(creditDate.value) : "",
    items: [...creditNoteItemsArray.value],
    referenced_invoice_document_ids: selectedInvoiceDocumentIds.value,
  });
  return (
    validated && {
      ...validated,
      items: validated.items.map((item) => ({
        ...item,
        price: item.price != null ? -Math.abs(item.price) : item.price,
      })),
    }
  );
}

const form = useSubOrderForm({
  kind: DocumentKind.creditNote,
  order: props.order,
  existingSubOrder: props.existingCreditNote,
  status: status,
  getStoredStatus: () => props.existingCreditNote?.status,
  getValues: getFormValues,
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
  getPayload,
  create: createCreditNote,
  update: updateCreditNote,
  getSaveErrorMessage: getEInvoiceValidationMessage,
  onSaved: (id) => emit("saved", id),
  onDeleted: () => emit("deleted"),
});

function onUpdatePositions(positions: CreditNoteItemCreate[]) {
  creditNoteItemsArray.value = positions;
}
</script>

<template>
  <SubOrderToolbar :form="form" />
  <div class="flex flex-row flex-wrap gap-8 pt-10">
    <section
      class="flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
    >
      <FloatLabel>
        <DatePicker
          :inputId="`${formId}-credit-date-input`"
          v-model="creditDate"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label :for="`${formId}-credit-date-input`">{{ t("creditNotes.fields.creditDate") }}</label>
      </FloatLabel>
      <FloatLabel class="min-w-32">
        <Select
          :id="`${formId}-credit-note-status`"
          v-model="status"
          :options="getEnumOptions('paymentStatus')"
          optionLabel="label"
          optionValue="value"
          class="w-full"
        />
        <label :for="`${formId}-credit-note-status`">{{ t("common.statusWithColon") }}</label>
      </FloatLabel>
    </section>
  </div>
  <FloatLabel class="mt-8">
    <Textarea
      :id="`${formId}-description`"
      v-model="description"
      class="w-full"
      autoResize
      rows="2"
      cols="30"
    />
    <label :for="`${formId}-description`">{{ t("subOrders.description") }}</label>
  </FloatLabel>

  <Divider />

  <div v-if="invoiceDocuments.length > 0" class="mt-6 mb-6">
    <FloatLabel>
      <MultiSelect
        :id="`${formId}-referenced-invoices`"
        v-model="selectedInvoiceDocumentIds"
        :options="invoiceDocuments"
        optionLabel="id"
        optionValue="id"
        class="w-full"
        display="chip"
        :showToggleAll="false"
      />
      <label :for="`${formId}-referenced-invoices`">{{
        t("creditNotes.fields.referencedInvoices")
      }}</label>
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
