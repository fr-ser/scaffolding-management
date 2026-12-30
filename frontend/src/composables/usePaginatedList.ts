import { type Ref, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import type { PaginationResponse } from "@/global/types/backendTypes";
import { debounce } from "@/helpers/utils";

const PAGE_SIZE = 20;

/**
 * A list that is loaded from the start up to `take` entries, which `loadMore` raises.
 * It is loaded again when `search` changes; the first `load` is up to the caller.
 */
export default function usePaginatedList<Item>(
  getItems: (options: { search: string; take: number }) => Promise<PaginationResponse<Item>>,
  options: {
    /** Combines the loaded items with the shown ones, which are replaced by default. */
    merge?: (loaded: Item[], shown: Item[]) => Item[];
    /** Keeps the search and the number of entries when the user opens an entry and comes back. */
    isKeptInUrl?: boolean;
  } = {},
) {
  // the cast avoids Vue's UnwrapRef, which does not resolve for a generic type
  const items = ref([]) as Ref<Item[]>;
  const search = ref("");
  const take = ref(PAGE_SIZE);
  const hasMore = ref(false);
  if (options.isKeptInUrl) keepInUrl(search, take);

  let latestRequest = 0;
  let requestedSearch: string | undefined;
  let requestedTake: number | undefined;

  async function load() {
    const request = ++latestRequest;
    requestedSearch = search.value;
    requestedTake = take.value;
    const response = await getItems({ search: search.value, take: take.value });
    // responses can arrive in another order than their requests
    if (request !== latestRequest) return;

    items.value = options.merge ? options.merge(response.data, items.value) : response.data;
    hasMore.value = response.data.length !== response.totalCount;
  }

  async function loadMore() {
    take.value += PAGE_SIZE;
    await load();
  }

  watch(
    [search, take],
    debounce(() => {
      if (search.value !== requestedSearch || take.value !== requestedTake) load();
    }, 250),
  );

  return { items, search, hasMore, load, loadMore };
}

/** Starts with the values of the URL and writes changes back, without an entry in the history for each of them. */
function keepInUrl(search: Ref<string>, take: Ref<number>) {
  const route = useRoute();
  const router = useRouter();
  // the route changes before the page is left
  const { path } = route;
  let isLeft = false;
  onUnmounted(() => (isLeft = true));

  const getQuery = () => ({
    search: search.value || undefined,
    take: take.value === PAGE_SIZE ? undefined : String(take.value),
  });
  let writtenQuery: ReturnType<typeof getQuery> | undefined;

  function readQuery() {
    search.value = typeof route.query.search === "string" ? route.query.search : "";
    const number = Number(route.query.take);
    take.value = Number.isInteger(number) && number > PAGE_SIZE ? number : PAGE_SIZE;
  }
  readQuery();

  watch(
    [search, take],
    debounce(() => {
      if (isLeft || route.path !== path) return;
      const query = getQuery();
      if (query.search === route.query.search && query.take === route.query.take) return;
      writtenQuery = query;
      router.replace({ query: { ...route.query, ...query } });
    }, 250),
  );

  // Another link to this list, e.g. the one of the navigation, starts it anew.
  // Changes written above are left out, as the user may have typed on in the meantime.
  watch(
    () => [route.path, route.query.search, route.query.take],
    ([newPath, newSearch, newTake]) => {
      if (newPath !== path) return;
      if (writtenQuery && newSearch === writtenQuery.search && newTake === writtenQuery.take)
        return;
      writtenQuery = undefined;
      readQuery();
    },
  );
}
