<script setup lang="ts">
import CreditNoteEdit from "@/components/orders/CreditNoteEdit.vue";
import InvoiceEdit from "@/components/orders/InvoiceEdit.vue";
import OfferEdit from "@/components/orders/OfferEdit.vue";
import OverdueNoticeEdit from "@/components/orders/OverdueNoticeEdit.vue";
import { DocumentKind } from "@/global/types/appTypes";
import type { CreditNote, Invoice, Offer, Order, OverdueNotice } from "@/global/types/entities";

defineProps<{
  kind: DocumentKind;
  /** Undefined for a new sub-order */
  subOrder?: Offer | Invoice | CreditNote | OverdueNotice;
  order: Order;
  isReverseVat?: boolean;
}>();

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();
</script>

<template>
  <OfferEdit
    v-if="kind === DocumentKind.offer"
    :order="order"
    :is-reverse-vat="isReverseVat"
    :existing-offer="subOrder as Offer"
    @deleted="emit('deleted')"
    @saved="(id) => emit('saved', id)"
  />
  <InvoiceEdit
    v-else-if="kind === DocumentKind.invoice"
    :order="order"
    :is-reverse-vat="isReverseVat"
    :existing-invoice="subOrder as Invoice"
    @deleted="emit('deleted')"
    @saved="(id) => emit('saved', id)"
  />
  <CreditNoteEdit
    v-else-if="kind === DocumentKind.creditNote"
    :order="order"
    :is-reverse-vat="isReverseVat"
    :existing-credit-note="subOrder as CreditNote"
    @deleted="emit('deleted')"
    @saved="(id) => emit('saved', id)"
  />
  <OverdueNoticeEdit
    v-else-if="kind === DocumentKind.overdueNotice"
    :order="order"
    :existing-overdue-notice="subOrder as OverdueNotice"
    @deleted="emit('deleted')"
    @saved="(id) => emit('saved', id)"
  />
</template>
