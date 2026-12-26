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
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import {
  createOverdueNotice,
  deleteSubOrder,
  getDocumentsByOrder,
  isAppErrorCode,
  updateOverdueNotice,
} from "@/backendClient";
import DraftBanner from "@/components/common/DraftBanner.vue";
import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import useConfirmations from "@/composables/useConfirmations";
import useDraft from "@/composables/useDraft";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import { useOverdueNoticeValidation } from "@/composables/useOrderLogic";
import useUnsavedChanges from "@/composables/useUnsavedChanges";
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
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { InvoiceDocument, Order, OverdueNotice } from "@/global/types/entities";
import { getSubOrderDraftLabel, hasSubOrderContent } from "@/helpers/subOrderDraft";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";
import { useUserStore } from "@/store";

const props = defineProps<{
  existingOverdueNotice?: OverdueNotice;
  order: Order;
}>();

// we create this intermediate variable to allow setting the offer after saving
const finalExistingSubOrder = ref(props.existingOverdueNotice);

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();
const userStore = useUserStore();

const noticeLevel = ref(finalExistingSubOrder.value?.notice_level || OverdueNoticeLevel.first);
const paymentStatus = ref(
  finalExistingSubOrder.value?.payment_status || OverdueNoticePaymentStatus.initial,
);
const noticeCosts = ref(finalExistingSubOrder.value?.notice_costs || 0);
const defaultInterest = ref(finalExistingSubOrder.value?.default_interest || 0);
const description = ref(finalExistingSubOrder.value?.description || "");
const noticeDate = ref<Date>(
  finalExistingSubOrder.value ? parseISO(finalExistingSubOrder.value.notice_date) : new Date(),
);
const paymentTarget = ref<Date | undefined>(
  finalExistingSubOrder.value
    ? parseISO(finalExistingSubOrder.value.payment_target)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
);
const paymentsUntil = ref<Date>(
  finalExistingSubOrder.value ? parseISO(finalExistingSubOrder.value.payments_until) : new Date(),
);
const itemsArray = ref<InvoiceDocument[]>(finalExistingSubOrder.value?.invoice_documents || []);

const enrichedItems = computed(() => {
  return itemsArray.value.map((item) => ({
    invoiceDocument: item,
    vatRate: item.client_reverse_vat ? 0 : getVatRate({ isoDate: item.service_dates[0] }),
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

async function onClickedDelete() {
  const confirmationResult = await confirm.showConfirmation(t("overdueNotices.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteSubOrder(finalExistingSubOrder.value!.id, DocumentKind.overdueNotice);
    markSaved();
    notifications.showNotification(t("overdueNotices.deleted"));
    emit("deleted");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
      notifications.showNotification(t("overdueNotices.deleteHasDocuments"), "error");
    } else {
      notifications.showNotification(t("overdueNotices.deleteFailed"), "error");
    }
  }
}

const validation = useOverdueNoticeValidation();

const { isRunning: isSaving, run: onClickSave } = useExclusiveAction(saveOverdueNotice);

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

const mayEdit = () => userStore.permissions.includes(UserPermissions.SUB_ORDERS_EDIT);
const draft = useDraft({
  type: "overdueNotice",
  orderId: props.order.id,
  isNew: () => !finalExistingSubOrder.value,
  mayCreate: mayEdit,
  getValues: getFormValues,
  hasContent: (values) =>
    hasSubOrderContent(values) || Boolean(values.notice_costs) || Boolean(values.default_interest),
  getLabel: (values) => getSubOrderDraftLabel(values, props.order),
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
});
const { markSaved } = useUnsavedChanges({
  getValues: getFormValues,
  isSaving,
  isTracked: mayEdit,
  draft,
});

async function saveOverdueNotice() {
  const payload = validation.validateAndCleanPayload({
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
  if (!payload) return;

  let savedOverdueNotice;
  try {
    savedOverdueNotice =
      finalExistingSubOrder.value != null
        ? await updateOverdueNotice(finalExistingSubOrder.value.id, payload)
        : await createOverdueNotice(payload);
  } catch (error) {
    notifications.showNotification(
      isAppErrorCode(error, ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND)
        ? t("overdueNotices.invoiceNotInOrder")
        : t("overdueNotices.saveFailed"),
      "error",
    );
    return;
  }
  markSaved();
  if (finalExistingSubOrder.value != null) {
    notifications.showNotification(t("overdueNotices.updated"));
    emit("saved", finalExistingSubOrder.value.id);
  } else {
    notifications.showNotification(t("overdueNotices.created"));
    finalExistingSubOrder.value = savedOverdueNotice;
    emit("saved", savedOverdueNotice.id);
  }
}
</script>

<template>
  <DraftBanner :draft="draft" />
  <div class="flex flex-row flex-wrap gap-y-2 gap-x-8 sm:justify-end">
    <CreateDocumentButton
      v-if="finalExistingSubOrder"
      :kind="DocumentKind.overdueNotice"
      :id="finalExistingSubOrder.id"
      :has-existing-document="(finalExistingSubOrder.documents?.length || 0) > 0"
    />
    <div class="grow" />
    <Button
      v-if="finalExistingSubOrder"
      @click="onClickedDelete"
      :label="t('overdueNotices.delete')"
      severity="danger"
      text
      raised
    />
    <Button
      @click="onClickSave"
      :loading="isSaving"
      :label="t('overdueNotices.save')"
      text
      raised
    />
  </div>
  <!-- wraps only from sm: in a wrapping column the fields keep their own width and stick out of a phone screen -->
  <!-- the inputs of InputNumber need a relative width to shrink with them -->
  <section
    class="mt-10 flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
  >
    <FloatLabel>
      <DatePicker
        id="payments-until"
        v-model="paymentsUntil"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label for="payments-until">{{ t("overdueNotices.fields.paymentsUntil") }}</label>
    </FloatLabel>
    <FloatLabel>
      <DatePicker
        id="notice-date"
        v-model="noticeDate"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label for="notice-date">{{ t("overdueNotices.fields.noticeDate") }}</label>
    </FloatLabel>
    <FloatLabel>
      <Select
        id="overdueType"
        v-model="noticeLevel"
        :options="getEnumOptions('overdueNoticeLevel')"
        optionLabel="label"
        optionValue="value"
        placeholder="overdue-notice-level"
      />
      <label for="overdue-notice-level">{{ t("overdueNotices.fields.noticeLevel") }}</label>
    </FloatLabel>
    <FloatLabel>
      <DatePicker
        id="payment-target"
        v-model="paymentTarget"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label for="payment-target">{{ t("overdueNotices.fields.paymentTarget") }}</label>
    </FloatLabel>
    <FloatLabel class="min-w-32">
      <Select
        id="payment-status"
        v-model="paymentStatus"
        :options="getEnumOptions('overdueNoticePaymentStatus')"
        optionLabel="label"
        optionValue="value"
        class="w-full"
      />
      <label for="payment-status">{{ t("overdueNotices.fields.paymentStatus") }}</label>
    </FloatLabel>
    <FloatLabel>
      <InputNumber
        id="notice-costs"
        inputClass="w-full"
        v-model="noticeCosts"
        locale="de-DE"
        :minFractionDigits="0"
        :maxFractionDigits="10"
        :inputProps="{ inputmode: 'decimal' }"
      />
      <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
      <label for="notice-costs">{{ t("overdueNotices.fields.noticeCosts") }}</label>
    </FloatLabel>
    <FloatLabel>
      <InputNumber
        id="default-interest"
        inputClass="w-full"
        v-model="defaultInterest"
        locale="de-DE"
        :minFractionDigits="0"
        :maxFractionDigits="10"
        :inputProps="{ inputmode: 'decimal' }"
      />
      <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
      <label for="default-interest">{{ t("overdueNotices.fields.defaultInterest") }}</label>
    </FloatLabel>
  </section>

  <FloatLabel class="mt-8">
    <Textarea id="description" v-model="description" class="w-full" autoResize rows="2" cols="30" />
    <label for="description">{{ t("subOrders.description") }}</label>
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
