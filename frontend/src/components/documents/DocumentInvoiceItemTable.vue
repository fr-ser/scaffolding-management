<script setup lang="ts">
import { computed } from "vue";

import { formatIsoDateString, formatNumber, getVatRate } from "@/global/helpers";
import {
  getInvoiceNetSum,
  getInvoiceTotals,
  getReminderTotals,
} from "@/global/invoiceCalculations";
import type { OverdueNoticeDocument } from "@/global/types/entities";

const props = defineProps<{
  document: OverdueNoticeDocument;
}>();

const invoiceTotals = computed(() => {
  const result = {} as Record<string, { net: number; vat: number; gross: number }>;

  for (const invoice of props.document.invoice_documents) {
    const net = getInvoiceNetSum(invoice.items);
    const vatRate = invoice.client_reverse_vat
      ? 0
      : getVatRate({ isoDate: invoice.service_dates[0] });

    result[invoice.id] = getInvoiceTotals(net, vatRate);
  }

  return result;
});

const totals = computed(() =>
  getReminderTotals(
    Object.values(invoiceTotals.value),
    props.document.notice_costs,
    props.document.default_interest,
  ),
);
</script>

<template>
  <table class="w-full item-table">
    <thead>
      <tr>
        <th>Rechnungsnummer</th>
        <th>Rechnungsdatum</th>
        <th>Fälligkeitsdatum</th>
        <th>Netto</th>
        <th>USt.</th>
        <th>Gesamt</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in document.invoice_documents" :key="item.id">
        <td>{{ item.id }}</td>
        <td>{{ formatIsoDateString(item.creation_date) }}</td>
        <td>{{ formatIsoDateString(item.payment_target) }}</td>
        <td>{{ formatNumber(invoiceTotals[item.id].net, { currency: true }) }}</td>
        <td>
          {{
            item.client_reverse_vat
              ? "-"
              : formatNumber(invoiceTotals[item.id].vat, {
                  currency: true,
                })
          }}
        </td>
        <td>
          {{ formatNumber(invoiceTotals[item.id].gross, { currency: true }) }}
        </td>
      </tr>
    </tbody>
  </table>

  <section class="mt-8">
    <div v-if="document.notice_costs">
      Zzgl. Mahnkosten in Höhe von: {{ formatNumber(document.notice_costs, { currency: true }) }}
    </div>
    <div v-if="document.default_interest">
      Zzgl. Verzugszinsen in Höhe von:
      {{ formatNumber(document.default_interest, { currency: true }) }}
    </div>
  </section>

  <table class="w-full mt-5 sum-table">
    <tbody>
      <tr class="font-bold">
        <td>Netto</td>
        <td>Umsatzsteuer</td>
        <td>Rechnungsbetrag</td>
      </tr>
      <tr>
        <td>
          {{ formatNumber(totals.net, { currency: true }) }}
        </td>
        <td>
          {{ formatNumber(totals.vat, { currency: true }) }}
        </td>
        <td>
          {{ formatNumber(totals.amountDue, { currency: true }) }}
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped lang="scss">
.item-table {
  th {
    border-bottom: 1px solid black;
  }

  td {
    border: 1px solid var(--document-table-border-color);
    text-align: center;
  }
}

.sum-table {
  td {
    border: 1px solid black;
    text-align: center;
  }
}
</style>
