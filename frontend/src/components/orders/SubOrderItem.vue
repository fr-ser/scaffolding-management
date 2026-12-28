<script setup lang="ts">
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import InputNumber from "primevue/inputnumber";
import InputText from "primevue/inputtext";
import Textarea from "primevue/textarea";
import { computed, ref, useId, watch } from "vue";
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
const itemId = useId();
const articleSearch = ref("");
const filteredArticles = ref<Article[]>([]);
const isArticlesListVisible = ref(false);

function update(changes: Partial<OfferItemCreate>) {
  emit("updated", { ...props.item, ...changes });
}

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
  return getVatRate(props.vatDate);
});

const lineTotals = computed(() => {
  const { price, amount } = props.item;
  if (price == null || amount == null) return undefined;
  return getInvoiceTotals(getInvoiceLineNet(price, amount), vatRate.value);
});

function chooseArticle(article: Article) {
  const { title, description, unit, price } = article;
  update({
    title,
    description,
    ...(article.kind === ArticleKind.item && { unit, price }),
  });
  isArticlesListVisible.value = false;
}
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
        <Button @click="emit('deleted')" icon="pi pi-times" severity="danger" text raised />
      </div>
    </div>
    <div class="flex gap-6 flex-col sm:flex-row">
      <section data-name="description" class="grow flex flex-col gap-6">
        <FloatLabel>
          <InputText
            :id="`${itemId}-title`"
            :modelValue="item.title"
            @update:modelValue="update({ title: $event })"
            class="w-full"
            :disabled="isAppManagedPosition"
          />
          <label :for="`${itemId}-title`">{{ t("common.title") }}</label>
        </FloatLabel>
        <FloatLabel>
          <Textarea
            :id="`${itemId}-description`"
            :modelValue="item.description"
            @update:modelValue="update({ description: $event })"
            class="w-full"
            autoResize
            rows="4"
            cols="30"
            :disabled="isAppManagedPosition"
          />
          <label :for="`${itemId}-description`">{{ t("common.itemDescription") }}</label>
        </FloatLabel>
      </section>
      <section
        data-name="amount"
        v-if="item.kind === ArticleKind.item"
        class="basis-48 flex flex-col gap-6"
      >
        <FloatLabel>
          <InputNumber
            :inputId="`${itemId}-amount`"
            :modelValue="item.amount"
            @update:modelValue="update({ amount: $event })"
            locale="de-DE"
            :minFractionDigits="0"
            :maxFractionDigits="10"
            fluid
            :disabled="isAppManagedPosition"
            :inputProps="{ inputmode: 'decimal' }"
          />
          <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
          <label :for="`${itemId}-amount`">{{ t("common.amount") }}</label>
        </FloatLabel>
        <FloatLabel>
          <UnitSelect
            :inputId="`${itemId}-unit`"
            :modelValue="item.unit"
            @update:modelValue="update({ unit: $event })"
            :disabled="isAppManagedPosition"
          />
          <label :for="`${itemId}-unit`">{{ t("common.unit") }}</label>
        </FloatLabel>
        <FloatLabel>
          <InputNumber
            :inputId="`${itemId}-price`"
            :modelValue="item.price"
            @update:modelValue="update({ price: $event })"
            locale="de-DE"
            :minFractionDigits="0"
            :maxFractionDigits="10"
            fluid
            :disabled="isAppManagedPosition"
            :inputProps="{ inputmode: 'decimal' }"
          />
          <!-- inputmode: decimal is required to show comma/dot on a mobile iOS keyboard -->
          <label :for="`${itemId}-price`">{{ t("common.price") }}</label>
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
