<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import MultiSelect from "primevue/multiselect";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { onMounted, ref } from "vue";

import {
  createCreditNote,
  deleteSubOrder,
  getDocumentsByOrder,
  isAppErrorCode,
  updateCreditNote,
} from "@/backendClient";
import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { useCreditNoteValidation } from "@/composables/useOrderLogic";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type { CreditNoteItemCreate } from "@/global/types/dataEditTypes";
import type { CreditNote, InvoiceDocument, Order } from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { formatDateToIsoString } from "@/helpers/utils";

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

const confirm = useConfirmations();
const notifications = useNotifications();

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
onMounted(async () => {
  const docs = await getDocumentsByOrder(props.order.id, {
    kind: DocumentKind.invoice,
    withItems: false,
  });
  invoiceDocuments.value = docs as InvoiceDocument[];
});

async function onDeleteCreditNote() {
  const confirmationResult = await confirm.showConfirmation(
    "Möchten Sie die Gutschrift wirklich löschen?",
  );
  if (!confirmationResult) return;

  try {
    await deleteSubOrder(finalExistingSubOrder.value!.id, DocumentKind.creditNote);
    notifications.showNotification("Die Gutschrift wurde gelöscht.");
    emit("deleted");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
      notifications.showNotification(
        "Es existieren noch Dokumente für diese Gutschrift. Diese müssen zuerst gelöscht werden.",
        "error",
      );
    } else {
      notifications.showNotification("Die Gutschrift konnte nicht gelöscht werden.", "error");
    }
  }
}

const validation = useCreditNoteValidation();

async function onSaveCreditNote() {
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
      getEInvoiceValidationMessage(error) || "Die Gutschrift konnte nicht gespeichert werden.",
      "error",
    );
    return;
  }
  if (finalExistingSubOrder.value != null) {
    notifications.showNotification("Die Gutschriftsänderung wurde gespeichert.");
    emit("saved", finalExistingSubOrder.value.id);
  } else {
    notifications.showNotification("Eine neue Gutschrift wurde erstellt.");
    finalExistingSubOrder.value = savedCreditNote;
    emit("saved", savedCreditNote.id);
  }
}

function onUpdatePositions(positions: CreditNoteItemCreate[]) {
  creditNoteItemsArray.value = positions;
}
</script>

<template>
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
      label="Gutschrift löschen"
      severity="danger"
      text
      raised
    />
    <Button @click="onSaveCreditNote" label="Gutschrift speichern" text raised />
  </div>
  <div class="flex flex-row flex-wrap gap-8 pt-10">
    <section
      class="flex flex-col flex-wrap justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:items-center"
    >
      <FloatLabel>
        <DatePicker
          id="credit-date-input"
          v-model="creditDate"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label for="credit-date-input">Gutschriftsdatum</label>
      </FloatLabel>
      <FloatLabel class="min-w-32">
        <Select
          id="credit-note-status"
          v-model="status"
          :options="Object.values(PaymentStatus)"
          class="w-full"
        />
        <label for="credit-note-status">Status:</label>
      </FloatLabel>
    </section>
  </div>
  <FloatLabel class="mt-8">
    <Textarea id="description" v-model="description" class="w-full" autoResize rows="2" cols="30" />
    <label for="description">Beschreibung</label>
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
      <label for="referenced-invoices">Referenzierte Rechnungen</label>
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
