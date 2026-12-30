<script setup lang="ts">
import Button from "primevue/button";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import { getOpenInvoices } from "@/backendClient";
import usePaginatedList from "@/composables/usePaginatedList";
import { formatIsoDateString, formatNumber } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import type { OpenInvoice } from "@/global/types/backendTypes";
import { getOrderEditPath } from "@/helpers/routes";

const { t } = useI18n();

const {
  items: invoices,
  hasMore,
  load,
  loadMore,
} = usePaginatedList(({ take }) => getOpenInvoices({ take }), { isKeptInUrl: true });
const isLoaded = ref(false);

onMounted(async () => {
  await load();
  isLoaded.value = true;
});

function getClientLabel(invoice: OpenInvoice) {
  const fullName = [invoice.client_first_name, invoice.client_last_name].filter(Boolean).join(" ");
  return invoice.client_company_name || fullName;
}

function getDueLabel(invoice: OpenInvoice) {
  if (invoice.days_overdue > 0) {
    return t("reports.openInvoices.daysOverdue", invoice.days_overdue);
  }
  if (invoice.days_overdue === 0) return t("reports.openInvoices.dueToday");
  return t("reports.openInvoices.dueOn", { date: formatIsoDateString(invoice.payment_target) });
}
</script>

<template>
  <p v-if="isLoaded && invoices.length === 0" class="ml-2">{{ t("reports.openInvoices.none") }}</p>
  <!-- on phones every value gets its own cell of two columns, as four do not fit beside each other -->
  <div
    v-if="invoices.length > 0"
    class="hidden sm:grid grid-cols-[1fr_2fr_1fr_1fr] gap-x-4 px-4 pb-1 font-bold"
  >
    <span>{{ t("reports.openInvoices.invoice") }}</span>
    <span>{{ t("reports.openInvoices.client") }}</span>
    <span class="text-right">{{ t("reports.openInvoices.amount") }}</span>
    <span class="text-right">{{ t("reports.openInvoices.due") }}</span>
  </div>
  <router-link
    v-for="invoice in invoices"
    :key="invoice.invoice_id"
    :to="getOrderEditPath(invoice.order_id, DocumentKind.invoice, invoice.invoice_id)"
    class="mb-1 grid grid-cols-2 gap-x-4 rounded-sm border border-slate-300 bg-white px-4 py-2 hover:border-primary sm:grid-cols-[1fr_2fr_1fr_1fr]"
    data-testid="open-invoice"
  >
    <span class="underline">
      {{ invoice.document_id ?? t("reports.openInvoices.withoutDocument") }}
    </span>
    <span class="order-last col-span-2 min-w-0 wrap-anywhere sm:order-none sm:col-span-1">
      {{ getClientLabel(invoice) }}
    </span>
    <span class="text-right">{{ formatNumber(invoice.gross_amount, { currency: true }) }}</span>
    <span class="col-span-2 sm:col-span-1 sm:text-right">{{ getDueLabel(invoice) }}</span>
  </router-link>
  <div class="mt-2 flex justify-center">
    <Button v-if="hasMore" @click="loadMore">{{ t("reports.openInvoices.loadMore") }}</Button>
  </div>
</template>
