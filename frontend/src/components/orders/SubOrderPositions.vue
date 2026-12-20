<script setup lang="ts">
import Button from "primevue/button";
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";

import SubOrderItem from "@/components/orders/SubOrderItem.vue";
import useNotifications from "@/composables/useNotifications";
import { getAutomaticRentalNote } from "@/composables/useOrderLogic";
import { formatNumber, getVatRate } from "@/global/helpers";
import { getInvoiceNetSum, getInvoiceTotals } from "@/global/invoiceCalculations";
import { ArticleKind } from "@/global/types/appTypes";
import type { InvoiceItemCreate, OfferItemCreate } from "@/global/types/dataEditTypes";
import { formatDateToIsoString, getScrollableParent } from "@/helpers/utils";
import { getEnumLabel } from "@/i18n/enums";

interface ExtendedItem extends OfferItemCreate {
  managedPosition?: boolean;
}

const props = defineProps<{
  subOrderPositions: ExtendedItem[];
  vatDate: Date;
  hasAutomaticRentalNote: boolean;
  negate?: boolean;
  isReverseVat?: boolean;
}>();

const emit = defineEmits<{
  updatePositions: [ExtendedItem[]];
  removeAutomaticRentalNote: [];
}>();

const vatDateString = computed(() => formatDateToIsoString(props.vatDate));
const vatRate = computed(() => getVatRate({ isoDate: vatDateString.value }));

const { t } = useI18n();
const notifications = useNotifications();

const itemsNetSum = computed(() => {
  const sum = getInvoiceNetSum(props.subOrderPositions);
  return props.negate ? -sum : sum;
});

const totals = computed(() => getInvoiceTotals(itemsNetSum.value, vatRate.value));

const automaticRentalNoteItem = computed(() => {
  return getAutomaticRentalNote(itemsNetSum.value);
});

function onItemDelete(index: number) {
  emit(
    "updatePositions",
    props.subOrderPositions.filter((_, elementIndex) => elementIndex !== index),
  );
}

function onItemUpdate(index: number, item: InvoiceItemCreate) {
  emit(
    "updatePositions",
    props.subOrderPositions.map((element, elementIndex) => {
      if (elementIndex === index) {
        return item;
      } else {
        return element;
      }
    }),
  );
}

const scrollAnchor = ref<HTMLElement | null>(null);

async function onItemCreate(kind: ArticleKind) {
  emit("updatePositions", [...props.subOrderPositions, { kind, title: "", description: "" }]);

  await nextTick(); // wait for DOM update

  const anchor = scrollAnchor.value;
  const scrollable = getScrollableParent(anchor);

  if (scrollable && anchor) {
    scrollable.scrollTo({
      top: anchor.offsetTop,
      behavior: "smooth",
    });
  }
}
</script>

<template>
  <div class="flex flex-row justify-between flex-wrap gap-4">
    <div class="grow flex flex-row flex-wrap gap-x-10 gap-y-2 items-center">
      <div class="font-bold">{{ t("subOrders.sum") }}</div>
      <span>{{
        t("subOrders.net", { amount: formatNumber(itemsNetSum, { currency: true }) })
      }}</span>
      <span>{{
        t("subOrders.vat", {
          amount: isReverseVat ? "-" : formatNumber(totals.vat, { currency: true }),
        })
      }}</span>
      <span>{{
        t("subOrders.gross", {
          amount: isReverseVat ? "-" : formatNumber(totals.gross, { currency: true }),
        })
      }}</span>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        @click="
          onItemCreate(ArticleKind.item);
          notifications.showNotification(t('positions.itemAdded'));
        "
        icon="pi pi-plus"
        :label="getEnumLabel('articleKind', ArticleKind.item)"
      />
      <Button
        @click="
          onItemCreate(ArticleKind.heading);
          notifications.showNotification(t('positions.headingAdded'));
        "
        icon="pi pi-plus"
        :label="getEnumLabel('articleKind', ArticleKind.heading)"
      />
    </div>
  </div>

  <SubOrderItem
    v-for="(item, idx) in subOrderPositions"
    :index="idx + 1"
    :item="item"
    :key="idx"
    :vat-date="vatDateString"
    :negate="negate"
    :is-reverse-vat="isReverseVat"
    @deleted="onItemDelete(idx)"
    @updated="onItemUpdate(idx, item)"
  />
  <div ref="scrollAnchor" style="height: 1px"></div>
  <SubOrderItem
    v-if="hasAutomaticRentalNote"
    :is-app-managed-position="true"
    :index="subOrderPositions.length + 1"
    :item="automaticRentalNoteItem"
    :key="automaticRentalNoteItem.description"
    :vat-date="vatDateString"
    :is-reverse-vat="isReverseVat"
    @deleted="emit('removeAutomaticRentalNote')"
  />
</template>
