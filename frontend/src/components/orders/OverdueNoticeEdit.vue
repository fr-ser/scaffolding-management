<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Dialog from "primevue/dialog";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import InputNumber from "primevue/inputnumber";
import ProgressSpinner from "primevue/progressspinner";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import {
  createOverdueNotice,
  getDocumentsByOrder,
  isAppErrorCode,
  updateOverdueNotice,
} from "@/backendClient";
import SubOrderToolbar from "@/components/orders/SubOrderToolbar.vue";
import { useOverdueNoticeValidation } from "@/composables/useOrderLogic";
import useSubOrderForm from "@/composables/useSubOrderForm";
import { formatIsoDateString, formatNumber, getVatRate } from "@/global/helpers";
import {
  getInvoiceNetSum,
  getInvoiceTotals,
  getReminderTotals,
} from "@/global/invoiceCalculations";
import {
  DocumentKind,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
} from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type { InvoiceDocument, Order, OverdueNotice } from "@/global/types/entities";
import { hasSubOrderContent } from "@/helpers/subOrderDraft";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";

const props = defineProps<{
  existingOverdueNotice?: OverdueNotice;
  order: Order;
}>();

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
// several sub-orders can be on the page, so the plain names would not be unique
const formId = useId();

const noticeLevel = ref(props.existingOverdueNotice?.notice_level || OverdueNoticeLevel.first);
const paymentStatus = ref(
  props.existingOverdueNotice?.payment_status || OverdueNoticePaymentStatus.initial,
);
const noticeCosts = ref(props.existingOverdueNotice?.notice_costs || 0);
const defaultInterest = ref(props.existingOverdueNotice?.default_interest || 0);
const description = ref(props.existingOverdueNotice?.description || "");
const noticeDate = ref<Date>(
  props.existingOverdueNotice ? parseISO(props.existingOverdueNotice.notice_date) : new Date(),
);
const paymentTarget = ref<Date | undefined>(
  props.existingOverdueNotice
    ? parseISO(props.existingOverdueNotice.payment_target)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
);
const paymentsUntil = ref<Date>(
  props.existingOverdueNotice ? parseISO(props.existingOverdueNotice.payments_until) : new Date(),
);
const itemsArray = ref<InvoiceDocument[]>(props.existingOverdueNotice?.invoice_documents || []);

const enrichedItems = computed(() => {
  return itemsArray.value.map((item) => ({
    invoiceDocument: item,
    vatRate: item.client_reverse_vat ? 0 : getVatRate(item.service_dates[0]),
    netSum: getInvoiceNetSum(item.items),
  }));
});

const itemsSum = computed(() =>
  getReminderTotals(
    enrichedItems.value.map((item) => getInvoiceTotals(item.netSum, item.vatRate)),
    noticeCosts.value,
    defaultInterest.value,
  ),
);

function onClickRemoveInvoice(deletedInvoiceId: string) {
  itemsArray.value = itemsArray.value.filter((item) => item.id !== deletedInvoiceId);
}

function onClickAddInvoice(newInvoiceDocument: InvoiceDocument) {
  itemsArray.value.push(newInvoiceDocument);
  isAddInvoiceVisible.value = false;
}

const isAddInvoiceVisible = ref(false);
const isAddInvoiceLoading = ref(false);
const unpaidInvoiceDocuments = ref<InvoiceDocument[]>([]);

async function loadUnpaidInvoiceDocuments() {
  return (await getDocumentsByOrder(props.order.id, {
    withItems: true,
    unpaid: true,
    kind: DocumentKind.invoice,
  })) as InvoiceDocument[];
}

async function onClickedSearchInvoice() {
  isAddInvoiceLoading.value = true;
  isAddInvoiceVisible.value = true;
  const allInvoices = await loadUnpaidInvoiceDocuments();
  unpaidInvoiceDocuments.value = allInvoices.filter(
    (invoice) => !itemsArray.value.some((item) => item.id === invoice.id),
  );
  isAddInvoiceLoading.value = false;
}

const validation = useOverdueNoticeValidation();

function getFormValues() {
  return {
    notice_level: noticeLevel.value,
    payment_status: paymentStatus.value,
    notice_costs: noticeCosts.value,
    default_interest: defaultInterest.value,
    description: description.value,
    notice_date: noticeDate.value,
    payment_target: paymentTarget.value,
    payments_until: paymentsUntil.value,
    invoice_documents: itemsArray.value.map((item) => item.id),
  };
}

function getPayload() {
  return validation.validateAndCleanPayload({
    order_id: props.order.id,
    payments_until: paymentsUntil.value ? formatDateToIsoString(paymentsUntil.value) : "",
    notice_date: noticeDate.value ? formatDateToIsoString(noticeDate.value) : "",
    notice_level: noticeLevel.value,
    payment_target: paymentTarget.value ? formatDateToIsoString(paymentTarget.value) : "",
    payment_status: paymentStatus.value,
    notice_costs: noticeCosts.value,
    default_interest: defaultInterest.value,
    description: description.value,
    invoice_documents: itemsArray.value.map((item) => item.id),
  });
}

const form = useSubOrderForm({
  kind: DocumentKind.overdueNotice,
  order: props.order,
  existingSubOrder: props.existingOverdueNotice,
  status: paymentStatus,
  getStoredStatus: () => props.existingOverdueNotice?.payment_status,
  getValues: getFormValues,
  async restore(values) {
    const unpaidInvoices = await loadUnpaidInvoiceDocuments();
    noticeLevel.value = values.notice_level;
    paymentStatus.value = values.payment_status;
    noticeCosts.value = values.notice_costs;
    defaultInterest.value = values.default_interest;
    description.value = values.description;
    noticeDate.value = values.notice_date;
    paymentTarget.value = values.payment_target;
    paymentsUntil.value = values.payments_until;
    // an invoice paid or deleted in the meantime is left out
    itemsArray.value = unpaidInvoices.filter(({ id }) => values.invoice_documents.includes(id));
  },
  hasContent: (values) =>
    hasSubOrderContent(values) || Boolean(values.notice_costs) || Boolean(values.default_interest),
  getPayload,
  create: createOverdueNotice,
  update: updateOverdueNotice,
  getSaveErrorMessage: (error) =>
    isAppErrorCode(error, ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND)
      ? t("overdueNotices.invoiceNotInOrder")
      : undefined,
  onSaved: (id) => emit("saved", id),
  onDeleted: () => emit("deleted"),
});
</script>

<template>
  <SubOrderToolbar :form="form" />
  <!-- wraps only from sm: in a wrapping column the fields keep their own width and stick out of a phone screen -->
  <!-- the inputs of InputNumber need a relative width to shrink with them -->
  <section
    class="mt-10 flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
  >
    <FloatLabel>
      <DatePicker
        :inputId="`${formId}-payments-until`"
        v-model="paymentsUntil"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label :for="`${formId}-payments-until`">{{
        t("overdueNotices.fields.paymentsUntil")
      }}</label>
    </FloatLabel>
    <FloatLabel>
      <DatePicker
        :inputId="`${formId}-notice-date`"
        v-model="noticeDate"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label :for="`${formId}-notice-date`">{{ t("overdueNotices.fields.noticeDate") }}</label>
    </FloatLabel>
    <FloatLabel>
      <Select
        :id="`${formId}-notice-level`"
        v-model="noticeLevel"
        :options="getEnumOptions('overdueNoticeLevel')"
        optionLabel="label"
        optionValue="value"
      />
      <label :for="`${formId}-notice-level`">{{ t("overdueNotices.fields.noticeLevel") }}</label>
    </FloatLabel>
    <FloatLabel>
      <DatePicker
        :inputId="`${formId}-payment-target`"
        v-model="paymentTarget"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label :for="`${formId}-payment-target`">{{
        t("overdueNotices.fields.paymentTarget")
      }}</label>
    </FloatLabel>
    <FloatLabel class="min-w-32">
      <Select
        :id="`${formId}-payment-status`"
        v-model="paymentStatus"
        :options="getEnumOptions('overdueNoticePaymentStatus')"
        optionLabel="label"
        optionValue="value"
        class="w-full"
      />
      <label :for="`${formId}-payment-status`">{{
        t("overdueNotices.fields.paymentStatus")
      }}</label>
    </FloatLabel>
    <FloatLabel>
      <InputNumber
        :inputId="`${formId}-notice-costs`"
        inputClass="w-full"
        v-model="noticeCosts"
        locale="de-DE"
        :minFractionDigits="0"
        :maxFractionDigits="10"
        :inputProps="{ inputmode: 'decimal' }"
      />
      <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
      <label :for="`${formId}-notice-costs`">{{ t("overdueNotices.fields.noticeCosts") }}</label>
    </FloatLabel>
    <FloatLabel>
      <InputNumber
        :inputId="`${formId}-default-interest`"
        inputClass="w-full"
        v-model="defaultInterest"
        locale="de-DE"
        :minFractionDigits="0"
        :maxFractionDigits="10"
        :inputProps="{ inputmode: 'decimal' }"
      />
      <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
      <label :for="`${formId}-default-interest`">{{
        t("overdueNotices.fields.defaultInterest")
      }}</label>
    </FloatLabel>
  </section>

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

  <div class="flex flex-row justify-between flex-wrap gap-4">
    <div class="grow flex flex-row flex-wrap gap-x-10 gap-y-2 items-center">
      <div class="font-bold">{{ t("subOrders.sum") }}</div>
      <span>{{
        t("subOrders.net", { amount: formatNumber(itemsSum.net, { currency: true }) })
      }}</span>
      <span>{{
        t("subOrders.vat", { amount: formatNumber(itemsSum.vat, { currency: true }) })
      }}</span>
      <span>{{
        t("subOrders.gross", { amount: formatNumber(itemsSum.amountDue, { currency: true }) })
      }}</span>
    </div>
    <div class="flex gap-2">
      <Button
        @click="onClickedSearchInvoice"
        icon="pi pi-plus"
        :label="t('overdueNotices.addInvoice')"
      />
    </div>
  </div>

  <div class="mt-2" v-for="item in enrichedItems" :key="item.invoiceDocument.id">
    <Divider />
    <div class="flex flex-row justify-between items-center gap-4">
      <div class="flex flex-row flex-wrap gap-6">
        <div>
          <span class="underline">{{ t("overdueNotices.invoice.number") }}</span>
          {{ item.invoiceDocument.id }}
        </div>
        <div>
          <span class="underline">{{ t("overdueNotices.invoice.date") }}</span>
          {{ formatIsoDateString(item.invoiceDocument.invoice_date) }}
        </div>
        <div>
          <span class="underline">{{ t("overdueNotices.invoice.dueDate") }}</span>
          {{ formatIsoDateString(item.invoiceDocument.payment_target) }}
        </div>
        <div>
          <span class="underline">{{ t("overdueNotices.invoice.grossAmount") }}</span>
          {{ formatNumber(getInvoiceTotals(item.netSum, item.vatRate).gross, { currency: true }) }}
        </div>
      </div>
      <Button
        class="shrink-0"
        @click="onClickRemoveInvoice(item.invoiceDocument.id)"
        icon="pi pi-trash"
        :label="t('common.remove')"
      />
    </div>
  </div>

  <Dialog
    class="w-full sm:w-4/6"
    v-model:visible="isAddInvoiceVisible"
    modal
    :header="t('overdueNotices.unpaidInvoicesDialogHeader')"
  >
    <div v-if="isAddInvoiceLoading" class="flex justify-center">
      <ProgressSpinner />
    </div>
    {{ unpaidInvoiceDocuments.length === 0 ? t("overdueNotices.noUnpaidInvoices") : null }}
    <div
      v-for="document in unpaidInvoiceDocuments"
      :key="document.id"
      class="border border-slate-300 hover:border-primary ps-4 py-2 my-2 cursor-pointer"
      @click="onClickAddInvoice(document)"
    >
      {{ document.id }}
    </div>
  </Dialog>
</template>
