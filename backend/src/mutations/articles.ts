import { DeleteResult } from "typeorm";

import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { ArticleCreatePayload, ArticleUpdatePayload } from "@/schemas/articles";
import { getItemUnitProblem } from "@/schemas/common";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

export async function createArticle(payload: ArticleCreatePayload): Promise<Article> {
  const dataSource = getAppDataSource();
  const maxId =
    (
      await dataSource.manager.query(
        "SELECT max(cast(substr(id,4) as integer)) as max_id from article",
      )
    )[0].max_id || 0;

  const article = dataSource.manager.create(Article, {
    ...payload,
    id: `Art${maxId + 1}`,
  });
  return await dataSource.manager.save(Article, article);
}

export async function updateArticle(id: string, payload: ArticleUpdatePayload): Promise<Article> {
  const dataSource = getAppDataSource();

  const storedArticle = await dataSource.manager.findOneBy(Article, { id });
  if (storedArticle == null) {
    throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  }
  const unitProblem = getItemUnitProblem({ ...storedArticle, ...payload });
  if (unitProblem !== undefined) {
    throw new ApiError(ErrorCode.INVALID_ITEM, 400, `Article: ${unitProblem.message}.`);
  }

  if (Object.keys(payload).length > 0) await dataSource.manager.update(Article, id, payload);
  const article = await dataSource.manager.findOneBy(Article, { id });

  if (article == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return article;
}

export async function deleteArticle(id: string): Promise<DeleteResult> {
  const result = await getAppDataSource().manager.delete(Article, { id });
  if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return result;
}
