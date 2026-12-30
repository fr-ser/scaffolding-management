import { flushPromises, shallowMount } from "@vue/test-utils";
import { beforeEach, expect, test, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import { getArticles } from "@/backendClient";
import ArticleItem from "@/components/articles/ArticleItem.vue";
import { ArticleKind } from "@/global/types/appTypes";
import ArticleView from "@/views/ArticleView.vue";

vi.mock("@/backendClient");

function getArticle(id: string) {
  const kind = ArticleKind.heading;
  return { id, kind, title: id, description: id, created_at: 0, updated_at: 0 };
}

beforeEach(() => {
  vi.mocked(getArticles).mockResolvedValue({
    data: [getArticle("Art1"), getArticle("Art2")],
    totalCount: 2,
  });
});

test("keeps the articles with unsaved changes when the list is loaded again", async () => {
  const wrapper = shallowMount(ArticleView, {
    global: {
      plugins: [
        createRouter({
          history: createMemoryHistory(),
          routes: [{ path: "/", component: ArticleView }],
        }),
      ],
    },
  });
  await flushPromises();
  const getItems = () => wrapper.findAllComponents(ArticleItem);
  const getTitles = () => getItems().map((item) => item.props("article").title);
  getItems()[1].vm.$emit("unsavedChanges", true);

  vi.mocked(getArticles).mockResolvedValue({ data: [getArticle("Art3")], totalCount: 1 });
  getItems()[0].vm.$emit("reloadArticleView");
  await flushPromises();
  expect(getTitles()).toEqual(["Art2", "Art3"]);

  getItems()[0].vm.$emit("unsavedChanges", false);
  getItems()[0].vm.$emit("reloadArticleView");
  await flushPromises();
  expect(getTitles()).toEqual(["Art3"]);
});
