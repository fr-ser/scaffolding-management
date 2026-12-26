<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { createInvoice, deleteSubOrder, isAppErrorCode, updateInvoice } from "@/backendClient";
import DraftBanner from "@/components/common/DraftBanner.vue";
import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import useConfirmations from "@/composables/useConfirmations";
import useDraft from "@/composables/useDraft";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import { getAutomaticRentalNote, useInvoiceValidation } from "@/composables/useOrderLogic";
import useUnsavedChanges from "@/composables/useUnsavedChanges";
import { getInvoiceNetSum } from "@/global/invoiceCalculations";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { InvoiceItemCreate } from "@/global/types/dataEditTypes";
import type { Invoice, Order } from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { getSubOrderDraftLabel, hasSubOrderContent } from "@/helpers/subOrderDraft";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";
import { useUserStore } from "@/store";

const props = defineProps<{
  existingInvoice?: Invoice;
  order: Order;
  isReverseVat?: boolean;
}>();

// we create this intermediate variable to allow setting the offer after saving
const finalExistingSubOrder = ref(props.existingInvoice);

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();
const userStore = useUserStore();

const hasAutomaticRentalNote = ref(!props.existingInvoice);

const status = ref(finalExistingSubOrder.value?.status || PaymentStatus.initial);
const description = ref(finalExistingSubOrder.value?.description || "");
const invoiceItemsArray = ref<InvoiceItemCreate[]>(finalExistingSubOrder.value?.items || []);
const invoiceDate = ref<Date>(
  finalExistingSubOrder.value ? parseISO(finalExistingSubOrder.value.invoice_date) : new Date(),
);
const paymentTarget = ref<Date>(
  finalExistingSubOrder.value
    ? parseISO(finalExistingSubOrder.value.payment_target)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
);
const serviceDates = ref<{ date?: Date }[]>(
  finalExistingSubOrder.value?.service_dates.map((date) => ({ date: parseISO(date) })) || [],
);

function onServiceDateDelete(index: number) {
  serviceDates.value = serviceDates.value.filter((_, itemIndex) => itemIndex !== index);
}

async function onDeleteInvoice() {
  const confirmationResult = await confirm.showConfirmation(t("invoices.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteSubOrder(finalExistingSubOrder.value!.id, DocumentKind.invoice);
    markSaved();
    notifications.showNotification(t("invoices.deleted"));
    emit("deleted");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
      notifications.showNotification(t("invoices.deleteHasDocuments"), "error");
    } else {
      notifications.showNotification(t("invoices.deleteFailed"), "error");
    }
  }
}

const validation = useInvoiceValidation();

const { isRunning: isSaving, run: onSaveInvoice } = useExclusiveAction(saveInvoice);

function getFormValues() {
  return {
    status: status.value,
    description: description.value,
    invoice_date: invoiceDate.value,
    payment_target: paymentTarget.value,
    // an empty row is not saved either
    service_dates: serviceDates.value.flatMap(({ date }) => date ?? []),
    items: invoiceItemsArray.value,
    has_automatic_rental_note: hasAutomaticRentalNote.value,
  };
}

const mayEdit = () => userStore.permissions.includes(UserPermissions.SUB_ORDERS_EDIT);
const draft = useDraft({
  type: "invoice",
  orderId: props.order.id,
  isNew: () => !finalExistingSubOrder.value,
  mayCreate: mayEdit,
  getValues: getFormValues,
  hasContent: hasSubOrderContent,
  getLabel: (values) => getSubOrderDraftLabel(values, props.order),
  restore(values) {
    status.value = values.status;
    description.value = values.description;
    invoiceDate.value = values.invoice_date;
    paymentTarget.value = values.payment_target;
    serviceDates.value = values.service_dates.map((date) => ({ date }));
    invoiceItemsArray.value = values.items;
    hasAutomaticRentalNote.value = values.has_automatic_rental_note;
  },
});
const { markSaved } = useUnsavedChanges({
  getValues: getFormValues,
  isSaving,
  isTracked: mayEdit,
  draft,
});

async function saveInvoice() {
  const payloadItems: InvoiceItemCreate[] = [...invoiceItemsArray.value];
  if (hasAutomaticRentalNote.value) {
    payloadItems.push(getAutomaticRentalNote(getInvoiceNetSum(invoiceItemsArray.value)));
  }

  const payload = validation.validateAndCleanPayload({
    order_id: props.order.id,
    status: status.value,
    description: description.value,
    invoice_date: invoiceDate.value ? formatDateToIsoString(invoiceDate.value) : "",
    payment_target: paymentTarget.value ? formatDateToIsoString(paymentTarget.value) : "",
    service_dates: serviceDates.value
      .filter((item) => Boolean(item.date))
      .map((element) => formatDateToIsoString(element.date as Date)),
    items: payloadItems,
  });
  if (!payload) return;

  let savedInvoice;
  try {
    savedInvoice =
      finalExistingSubOrder.value != null
        ? await updateInvoice(finalExistingSubOrder.value.id, payload)
        : await createInvoice(payload);
  } catch (error) {
    notifications.showNotification(
      getEInvoiceValidationMessage(error) || t("invoices.saveFailed"),
      "error",
    );
    return;
  }
  markSaved();
  if (finalExistingSubOrder.value != null) {
    notifications.showNotification(t("invoices.updated"));
    emit("saved", finalExistingSubOrder.value.id);
  } else {
    notifications.showNotification(t("invoices.created"));
    finalExistingSubOrder.value = savedInvoice;
    emit("saved", savedInvoice.id);
  }
}

function onUpdatePositions(positions: InvoiceItemCreate[]) {
  invoiceItemsArray.value = positions;
}
</script>

<template>
  <DraftBanner :draft="draft" />
  <div class="flex flex-row flex-wrap gap-y-2 gap-x-8 sm:justify-end">
    <CreateDocumentButton
      v-if="finalExistingSubOrder"
      :kind="DocumentKind.invoice"
      :id="finalExistingSubOrder.id"
      :has-existing-document="(finalExistingSubOrder.documents?.length || 0) > 0"
    />
    <div class="grow" />
    <Button
      v-if="finalExistingSubOrder"
      @click="onDeleteInvoice"
      :label="t('invoices.delete')"
      severity="danger"
      text
      raised
    />
    <Button @click="onSaveInvoice" :loading="isSaving" :label="t('invoices.save')" text raised />
  </div>
  <div class="flex flex-row flex-wrap gap-8 pt-10">
    <section
      class="flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
    >
      <FloatLabel>
        <DatePicker
          id="invoice-date-input"
          v-model="invoiceDate"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label for="invoice-date-input">{{ t("invoices.fields.invoiceDate") }}</label>
      </FloatLabel>
      <FloatLabel>
        <DatePicker
          id="payment-target-input"
          v-model="paymentTarget"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label for="payment-target-input">{{ t("invoices.fields.paymentTarget") }}</label>
      </FloatLabel>
      <FloatLabel class="min-w-32">
        <Select
          id="invoice-info-status"
          v-model="status"
          :options="getEnumOptions('paymentStatus')"
          optionLabel="label"
          optionValue="value"
          class="w-full"
        />
        <label for="invoice-info-status">{{ t("invoices.fields.status") }}</label>
      </FloatLabel>
    </section>
    <section
      class="flex flex-col justify-items-start gap-6 sm:flex-row sm:gap-8 sm:items-center flex-wrap"
    >
      <div
        class="flex flex-row justify-start gap-2 items-center w-full sm:w-auto"
        v-for="(item, idx) in serviceDates"
        :key="idx"
      >
        <FloatLabel class="w-full sm:w-auto">
          <DatePicker
            :id="`service-date-${idx + 1}`"
            v-model="item.date"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            class="w-full sm:w-auto"
          />
          <label :for="`service-date-${idx + 1}`">
            {{ t("invoices.fields.serviceDate", { index: idx + 1 }) }}
          </label>
        </FloatLabel>
        <Button @click="onServiceDateDelete(idx)" icon="pi pi-times" severity="danger" text />
      </div>
      <Button
        @click="serviceDates.push({})"
        icon="pi pi-plus"
        :label="t('invoices.addServiceDate')"
        rounded
        text
      />
    </section>
  </div>
  <FloatLabel class="mt-8">
    <Textarea id="description" v-model="description" class="w-full" autoResize rows="2" cols="30" />
    <label for="description">{{ t("subOrders.description") }}</label>
  </FloatLabel>

  <Divider />

  <SubOrderPositions
    :is-reverse-vat="isReverseVat"
    :vat-date="serviceDates.find((item) => item.date)?.date || invoiceDate || new Date()"
    :sub-order-positions="invoiceItemsArray"
    @update-positions="onUpdatePositions"
    :has-automatic-rental-note="hasAutomaticRentalNote"
    @remove-automatic-rental-note="hasAutomaticRentalNote = false"
  />
</template>
