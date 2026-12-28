import { type Ref, ref, watch } from "vue";

import type { PaginationResponse } from "@/global/types/backendTypes";
import { debounce } from "@/helpers/utils";

const PAGE_SIZE = 20;

/**
 * A list that is loaded from the start up to `take` entries, which `loadMore` raises.
 * It is loaded again when `search` changes; the first `load` is up to the caller.
 */
export default function usePaginatedList<Item>(
  getItems: (options: { search: string; take: number }) => Promise<PaginationResponse<Item>>,
  /** Combines the loaded items with the shown ones, which are replaced by default. */
  merge: (loaded: Item[], shown: Item[]) => Item[] = (loaded) => loaded,
) {
  // the cast avoids Vue's UnwrapRef, which does not resolve for a generic type
  const items = ref([]) as Ref<Item[]>;
  const search = ref("");
  const hasMore = ref(false);

  let take = PAGE_SIZE;
  let latestRequest = 0;

  async function load() {
    const request = ++latestRequest;
    const response = await getItems({ search: search.value, take });
    // responses can arrive in another order than their requests
    if (request !== latestRequest) return;

    items.value = merge(response.data, items.value);
    hasMore.value = response.data.length !== response.totalCount;
  }

  async function loadMore() {
    take += PAGE_SIZE;
    await load();
  }

  watch(search, debounce(load, 250));

  return { items, search, hasMore, load, loadMore };
}
