<script setup lang="ts">
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import InputNumber from "primevue/inputnumber";
import InputText from "primevue/inputtext";
import Textarea from "primevue/textarea";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getArticles } from "@/backendClient";
import UnitSelect from "@/components/common/UnitSelect.vue";
import { formatNumber, getVatRate } from "@/global/helpers";
import { getInvoiceLineNet, getInvoiceTotals } from "@/global/invoiceCalculations";
import { ArticleKind } from "@/global/types/appTypes";
import type { InvoiceItemCreate, OfferItemCreate } from "@/global/types/dataEditTypes";
import type { Article } from "@/global/types/entities";
import { debounce } from "@/helpers/utils";

const props = defineProps<{
  index: number;
  item: OfferItemCreate | InvoiceItemCreate;
  vatDate: string;
  isAppManagedPosition?: boolean;
  negate?: boolean;
  isReverseVat?: boolean;
}>();

const emit = defineEmits<{
  updated: [item: OfferItemCreate | InvoiceItemCreate];
  deleted: [];
}>();

const { t } = useI18n();
const articleSearch = ref("");
const filteredArticles = ref<Article[]>([]);
const isArticlesListVisible = ref(false);

// Not a ref of the first value: the component shows another item after one above it was deleted or a draft was filled in.
const editableItem = computed(() => props.item);

async function loadArticles() {
  const articlesList = (await getArticles({ search: articleSearch.value })).data;
  filteredArticles.value = articlesList.filter((article) => article.kind === props.item.kind);
}

watch(
  articleSearch,
  debounce(async () => {
    if (isArticlesListVisible.value) await loadArticles();
  }, 250),
);

async function openArticlesList() {
  articleSearch.value = "";
  isArticlesListVisible.value = true;
  await loadArticles();
}

const vatRate = computed(() => {
  return getVatRate({ isoDate: props.vatDate });
});

const lineTotals = computed(() => {
  if (editableItem.value.price == null || editableItem.value.amount == null) return undefined;
  return getInvoiceTotals(
    getInvoiceLineNet(editableItem.value.price, editableItem.value.amount),
    vatRate.value,
  );
});

function chooseArticle(article: Article) {
  editableItem.value.title = article.title;
  editableItem.value.description = article.description;
  if (article.kind === ArticleKind.item) {
    editableItem.value.unit = article.unit;
    editableItem.value.price = article.price;
  }
  isArticlesListVisible.value = false;
}
function onDeleteOfferItem() {
  emit("deleted");
}

watch(
  editableItem,
  () => {
    emit("updated", editableItem.value);
  },
  { deep: true },
);
</script>

<template>
  <Divider class="mt-6" />
  <div class="mb-2 flex flex-col gap-y-6">
    <!-- on phones the totals get their own row: beside the title they pushed the buttons onto each other -->
    <div class="flex flex-row flex-wrap justify-between items-center gap-y-2">
      <p class="font-bold mr-4">{{ t("positions.title", { index }) }}</p>
      <div v-if="lineTotals" class="order-last w-full sm:order-none sm:w-auto">
        {{
          t("positions.lineTotals", {
            net: formatNumber((negate ? -1 : 1) * lineTotals.net, { currency: true }),
            gross: isReverseVat
              ? "-"
              : formatNumber((negate ? -1 : 1) * lineTotals.gross, { currency: true }),
          })
        }}
      </div>
      <div class="flex shrink-0 gap-3">
        <Button
          @click="openArticlesList()"
          icon="pi pi-search"
          size="small"
          severity="secondary"
          text
          raised
          :disabled="isAppManagedPosition"
        />
        <Button @click="onDeleteOfferItem" icon="pi pi-times" severity="danger" text raised />
      </div>
    </div>
    <div class="flex gap-6 flex-col sm:flex-row">
      <section data-name="description" class="grow flex flex-col gap-6">
        <FloatLabel>
          <InputText
            id="titel"
            v-model="editableItem.title"
            class="w-full"
            :disabled="isAppManagedPosition"
          />
          <label for="titel">{{ t("common.title") }}</label>
        </FloatLabel>
        <FloatLabel>
          <Textarea
            id="text"
            v-model="editableItem.description"
            class="w-full"
            autoResize
            rows="4"
            cols="30"
            :disabled="isAppManagedPosition"
          />
          <label for="text">{{ t("common.itemDescription") }}</label>
        </FloatLabel>
      </section>
      <section
        data-name="amount"
        v-if="item.kind === ArticleKind.item"
        class="basis-48 flex flex-col gap-6"
      >
        <FloatLabel>
          <InputNumber
            id="number"
            v-model="editableItem.amount"
            locale="de-DE"
            :minFractionDigits="0"
            :maxFractionDigits="10"
            fluid
            :disabled="isAppManagedPosition"
            :inputProps="{ inputmode: 'decimal' }"
          />
          <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
          <label for="number">{{ t("common.amount") }}</label>
        </FloatLabel>
        <FloatLabel>
          <UnitSelect inputId="unit" v-model="editableItem.unit" :disabled="isAppManagedPosition" />
          <label for="unit">{{ t("common.unit") }}</label>
        </FloatLabel>
        <FloatLabel>
          <InputNumber
            inputId="price"
            v-model="editableItem.price"
            locale="de-DE"
            :minFractionDigits="0"
            :maxFractionDigits="10"
            fluid
            :disabled="isAppManagedPosition"
            :inputProps="{ inputmode: 'decimal' }"
          />
          <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
          <label for="price">{{ t("common.price") }}</label>
        </FloatLabel>
      </section>
    </div>
  </div>
  <Dialog
    class="w-full sm:w-4/6"
    v-model:visible="isArticlesListVisible"
    modal
    :header="t('positions.articlesDialogHeader')"
  >
    <InputText :placeholder="t('common.search')" class="w-full" v-model="articleSearch" />
    <Divider />
    <div v-for="article in filteredArticles" :key="article.id">
      <div
        @click="chooseArticle(article)"
        class="border border-slate-300 hover:border-primary ps-4 py-1 my-2"
      >
        {{ article.id }} - {{ article.title }}
      </div>
    </div>
  </Dialog>
</template>
