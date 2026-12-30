import { In, Not } from "typeorm";

import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { PaginationResponse } from "@/global/types/backendTypes";
import { ListQuery } from "@/schemas/common";

import { contains, getSearchPattern } from "./search";
import { createSimilarSearch } from "./similar";

// Shared by the API and the tools of the AI assistants.

export async function findArticles({
  skip,
  take,
  search,
}: ListQuery): Promise<PaginationResponse<Article>> {
  const query = getAppDataSource()
    .manager.createQueryBuilder(Article, "article")
    .take(take)
    .skip(skip)
    .orderBy("article.created_at", "DESC");
  if (search) {
    query.where(
      ["article.id", "article.title", "article.description"]
        .map((field) => contains(field))
        .join(" OR "),
      {
        search: getSearchPattern(search),
      },
    );
  }
  const [data, totalCount] = await query.getManyAndCount();
  return { data, totalCount };
}

/** Articles whose title is like the search text, besides those that are found already. */
export async function findSimilarArticles(search: string, foundIds: string[], limit: number) {
  const articles = await getAppDataSource().manager.find(Article, {
    where: { id: Not(In(foundIds)) },
    order: { created_at: "DESC" },
  });
  const find = createSimilarSearch(articles, ({ title }) => title);
  return find(search, { limit, besideFound: foundIds.length > 0 });
}
