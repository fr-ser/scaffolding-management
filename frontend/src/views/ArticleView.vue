<script setup lang="ts">
import Button from "primevue/button";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import InputText from "primevue/inputtext";
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";

import { getArticles } from "@/backendClient";
import ArticlesItem from "@/components/articles/ArticleItem.vue";
import usePaginatedList from "@/composables/usePaginatedList";
import { ArticleKind } from "@/global/types/appTypes";
import type { Article } from "@/global/types/entities";

const { t } = useI18n();

interface EditableArticle extends Article {
  isNew?: boolean;
  /** Tells new articles apart, which have no ID yet. */
  newKey?: number;
}
let newArticleCount = 0;
const unsavedKeys = new Set<string>();

function getKey(article: EditableArticle) {
  return article.isNew ? `new-${article.newKey}` : article.id;
}

function onUnsavedChanges(article: EditableArticle, hasUnsavedChanges: boolean) {
  if (hasUnsavedChanges) unsavedKeys.add(getKey(article));
  else unsavedKeys.delete(getKey(article));
}

const {
  items: articlesList,
  search,
  hasMore,
  load,
  loadMore,
} = usePaginatedList<EditableArticle>(getArticles, {
  isKeptInUrl: true,
  merge: (loaded, shown) => [
    // A search must not remove the forms with unsaved changes.
    ...shown.filter((article) => unsavedKeys.has(getKey(article))),
    ...loaded.filter((article) => !unsavedKeys.has(getKey(article))),
  ],
});

function createNewArticle() {
  articlesList.value.unshift({
    isNew: true,
    newKey: newArticleCount++,
    id: "", // will be replaced by the backend
    kind: ArticleKind.heading,
    title: "",
    description: "",
    // placeholders: the backend ignores them and sets the timestamps (in seconds) itself
    created_at: 0,
    updated_at: 0,
  });
}

onMounted(load);
</script>

<template>
  <div class="flex flex-col overflow-hidden h-full">
    <div class="flex w-full gap-x-6 mb-3">
      <IconField class="grow">
        <InputIcon class="pi pi-search" />
        <InputText
          v-model="search"
          :placeholder="t('articles.searchPlaceholder')"
          class="pl-10 w-full"
          data-testid="article-search-input"
        />
      </IconField>
      <Button
        @click="createNewArticle"
        :label="t('articles.create')"
        rounded
        :aria-label="t('articles.createAriaLabel')"
        data-testid="article-create-button"
      />
    </div>
    <div class="flex flex-col gap-2 grow overflow-auto">
      <ArticlesItem
        v-for="article in articlesList"
        :article="article"
        :is-new="article.isNew"
        :key="getKey(article)"
        @reload-article-view="load"
        @unsaved-changes="(value) => onUnsavedChanges(article, value)"
        data-testid="article-card"
      />
    </div>
    <div class="mt-2 flex justify-center">
      <Button v-if="hasMore" @click="loadMore">{{ t("articles.loadMore") }}</Button>
    </div>
  </div>
</template>
