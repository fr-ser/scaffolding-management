import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { PaginationResponse } from "@/global/types/backendTypes";
import { ListQuery } from "@/schemas/common";

import { contains, getSearchPattern } from "./search";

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
