import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { validateRequest } from "@/helpers/validateRequest";
import { findArticles } from "@/queries/articles";
import {
  ArticleCreatePayload,
  ArticleUpdatePayload,
  articleCreatePayload,
  articleUpdatePayload,
} from "@/schemas/articles";
import { ListQuery, getItemUnitProblem, listQuery } from "@/schemas/common";

export const articlesRouter = express.Router();

articlesRouter.get(
  "",
  [checkPermissionMiddleware(UserPermissions.ARTICLES_VIEW), validateRequest({ query: listQuery })],
  async (req: express.Request<object, unknown, unknown, ListQuery>, res: express.Response) => {
    res.json(await findArticles(req.query));
  },
);

articlesRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT),
    validateRequest({ body: articleUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const payload = req.body as ArticleUpdatePayload;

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
    res.json(article);
  },
);

articlesRouter.post(
  "/",
  [
    checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT),
    validateRequest({ body: articleCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const dataSource = getAppDataSource();
    const payload = req.body as ArticleCreatePayload;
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
    const results = await dataSource.manager.save(Article, article);
    res.json(results);
  },
);

articlesRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const result = await dataSource.manager.delete(Article, { id });
    if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(result);
  },
);
