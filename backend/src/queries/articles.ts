import { ILike } from "typeorm";

import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { PaginationResponse } from "@/global/types/backendTypes";
import { ListQuery } from "@/schemas/common";

// Shared by the API and the tools of the AI assistants.

export async function findArticles({
  skip,
  take,
  search,
}: ListQuery): Promise<PaginationResponse<Article>> {
  const [data, totalCount] = await getAppDataSource().manager.findAndCount(Article, {
    skip,
    take,
    order: { created_at: "DESC" },
    where: search
      ? [
          { id: ILike(`%${search}%`) },
          { title: ILike(`%${search}%`) },
          { description: ILike(`%${search}%`) },
        ]
      : undefined,
  });
  return { data, totalCount };
}
