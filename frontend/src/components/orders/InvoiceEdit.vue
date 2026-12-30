<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import { createInvoice, updateInvoice } from "@/backendClient";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import SubOrderToolbar from "@/components/orders/SubOrderToolbar.vue";
import { useInvoiceValidation } from "@/composables/useOrderLogic";
import useSubOrderForm from "@/composables/useSubOrderForm";
import { getInvoiceNetSum } from "@/global/invoiceCalculations";
import { getAutomaticRentalNote } from "@/global/rentalNote";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import type { InvoiceItemCreate } from "@/global/types/dataEditTypes";
import type { Invoice, Order } from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";

const props = defineProps<{
  existingInvoice?: Invoice;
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

const hasAutomaticRentalNote = ref(!props.existingInvoice);

const status = ref(props.existingInvoice?.status || PaymentStatus.initial);
const description = ref(props.existingInvoice?.description || "");
const invoiceItemsArray = ref<InvoiceItemCreate[]>(props.existingInvoice?.items || []);
const invoiceDate = ref<Date>(
  props.existingInvoice ? parseISO(props.existingInvoice.invoice_date) : new Date(),
);
const paymentTarget = ref<Date>(
  props.existingInvoice
    ? parseISO(props.existingInvoice.payment_target)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
);
const serviceDates = ref<{ date?: Date }[]>(
  props.existingInvoice?.service_dates.map((date) => ({ date: parseISO(date) })) || [],
);

function onServiceDateDelete(index: number) {
  serviceDates.value = serviceDates.value.filter((_, itemIndex) => itemIndex !== index);
}

const validation = useInvoiceValidation();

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

function getPayload() {
  const payloadItems: InvoiceItemCreate[] = [...invoiceItemsArray.value];
  if (hasAutomaticRentalNote.value) {
    payloadItems.push(getAutomaticRentalNote(getInvoiceNetSum(invoiceItemsArray.value)));
  }

  return validation.validateAndCleanPayload({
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
}

const form = useSubOrderForm({
  kind: DocumentKind.invoice,
  order: props.order,
  existingSubOrder: props.existingInvoice,
  status: { inForm: status, getStored: () => props.existingInvoice?.status },
  getValues: getFormValues,
  restore(values) {
    status.value = values.status;
    description.value = values.description;
    invoiceDate.value = values.invoice_date;
    paymentTarget.value = values.payment_target;
    serviceDates.value = values.service_dates.map((date) => ({ date }));
    invoiceItemsArray.value = values.items;
    hasAutomaticRentalNote.value = values.has_automatic_rental_note;
  },
  getPayload,
  create: createInvoice,
  update: updateInvoice,
  getSaveErrorMessage: getEInvoiceValidationMessage,
  onSaved: (id) => emit("saved", id),
  onDeleted: () => emit("deleted"),
});

function onUpdatePositions(positions: InvoiceItemCreate[]) {
  invoiceItemsArray.value = positions;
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
          :inputId="`${formId}-invoice-date-input`"
          v-model="invoiceDate"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label :for="`${formId}-invoice-date-input`">{{ t("invoices.fields.invoiceDate") }}</label>
      </FloatLabel>
      <FloatLabel>
        <DatePicker
          :inputId="`${formId}-payment-target-input`"
          v-model="paymentTarget"
          dateFormat="dd/mm/yy"
          showIcon
          iconDisplay="input"
        />
        <label :for="`${formId}-payment-target-input`">{{
          t("invoices.fields.paymentTarget")
        }}</label>
      </FloatLabel>
      <FloatLabel class="min-w-32">
        <Select
          :id="`${formId}-invoice-info-status`"
          v-model="status"
          :options="getEnumOptions('paymentStatus')"
          optionLabel="label"
          optionValue="value"
          class="w-full"
        />
        <label :for="`${formId}-invoice-info-status`">{{ t("invoices.fields.status") }}</label>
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
            :inputId="`${formId}-service-date-${idx + 1}`"
            v-model="item.date"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            class="w-full sm:w-auto"
          />
          <label :for="`${formId}-service-date-${idx + 1}`">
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

  <SubOrderPositions
    :is-reverse-vat="isReverseVat"
    :vat-date="serviceDates.find((item) => item.date)?.date || invoiceDate || new Date()"
    :sub-order-positions="invoiceItemsArray"
    @update-positions="onUpdatePositions"
    :has-automatic-rental-note="hasAutomaticRentalNote"
    @remove-automatic-rental-note="hasAutomaticRentalNote = false"
  />
</template>
