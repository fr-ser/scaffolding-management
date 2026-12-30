import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h, onMounted } from "vue";
import { RouterView, createMemoryHistory, createRouter } from "vue-router";

import usePaginatedList from "@/composables/usePaginatedList";
import type { PaginationResponse } from "@/global/types/backendTypes";

test("ignores a response that arrives after the one of a later request", async () => {
  const finish: ((response: PaginationResponse<string>) => void)[] = [];
  const list = usePaginatedList<string>(() => new Promise((resolve) => finish.push(resolve)));

  const firstLoad = list.load();
  const secondLoad = list.load();
  finish[1]({ data: ["new"], totalCount: 1 });
  finish[0]({ data: ["old"], totalCount: 5 });
  await Promise.all([firstLoad, secondLoad]);

  expect(list.items.value).toEqual(["new"]);
  expect(list.hasMore.value).toBe(false);
});

test("loads more items until all are shown", async () => {
  const allItems = Array.from({ length: 30 }, (_, index) => index);
  const getItems = vi.fn(async ({ take }: { take: number }) => ({
    data: allItems.slice(0, take),
    totalCount: allItems.length,
  }));
  const list = usePaginatedList(getItems);

  await list.load();
  expect(list.items.value).toHaveLength(20);
  expect(list.hasMore.value).toBe(true);

  await list.loadMore();
  expect(list.items.value).toEqual(allItems);
  expect(list.hasMore.value).toBe(false);
});

describe("kept in the URL", () => {
  const getItems = vi.fn(async (options: { search: string; take: number }) => ({
    data: [options.search],
    totalCount: 100,
  }));

  async function openList(path: string) {
    const list = {} as ReturnType<typeof usePaginatedList<string>>;
    const ListView = defineComponent({
      setup() {
        Object.assign(list, usePaginatedList(getItems, { isKeptInUrl: true }));
        onMounted(list.load);
        return () => null;
      },
    });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/orders", component: ListView },
        { path: "/orders/1/edit", component: { render: () => null } },
      ],
    });
    await router.push(path);
    mount({ render: () => h(RouterView) }, { global: { plugins: [router] } });
    return { list, router };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    getItems.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("starts with the search and the number of entries of the URL", async () => {
    const { list } = await openList("/orders?search=roof&take=60");

    expect(list.search.value).toBe("roof");
    expect(getItems.mock.calls).toEqual([[{ search: "roof", take: 60 }]]);
  });

  test("still has them after opening an entry and going back", async () => {
    const { list, router } = await openList("/orders");

    list.search.value = "roof";
    await vi.runAllTimersAsync();
    await list.loadMore();
    await vi.runAllTimersAsync();
    expect(router.currentRoute.value.fullPath).toBe("/orders?search=roof&take=40");

    getItems.mockClear();
    await router.push("/orders/1/edit");
    router.back();
    await vi.runAllTimersAsync();
    expect(getItems.mock.calls).toEqual([[{ search: "roof", take: 40 }]]);
  });

  test("starts anew when the user opens the list from the navigation", async () => {
    const { list, router } = await openList("/orders?search=roof&take=60");
    getItems.mockClear();

    await router.push("/orders");
    await vi.runAllTimersAsync();

    expect(list.search.value).toBe("");
    expect(getItems.mock.calls).toEqual([[{ search: "", take: 20 }]]);
    expect(router.currentRoute.value.fullPath).toBe("/orders");
  });

  test("ignores a number of entries that is none", async () => {
    await openList("/orders?take=many");

    expect(getItems).toHaveBeenCalledWith({ search: "", take: 20 });
  });
});
