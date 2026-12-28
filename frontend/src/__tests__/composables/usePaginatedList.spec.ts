import { expect, test, vi } from "vitest";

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
