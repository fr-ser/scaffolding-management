import express from "express";
import { FindOneOptions, ILike } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { ErrorCode, PaginationResponse, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { validateItemUnit } from "@/helpers/validateItems";
import { validateRequest } from "@/helpers/validateRequest";
import {
  ArticleCreatePayload,
  ArticleUpdatePayload,
  articleCreatePayload,
  articleUpdatePayload,
} from "@/schemas/articles";
import { ListQuery, listQuery } from "@/schemas/common";

export const articlesRouter = express.Router();

articlesRouter.get(
  "",
  [checkPermissionMiddleware(UserPermissions.ARTICLES_VIEW), validateRequest({ query: listQuery })],
  async (req: express.Request<object, unknown, unknown, ListQuery>, res: express.Response) => {
    const { skip, take, search } = req.query;
    const dataSource = getAppDataSource();

    let whereClause: FindOneOptions<Article>["where"] = undefined;

    if (search) {
      whereClause = [
        { id: ILike(`%${search}%`) },
        { title: ILike(`%${search}%`) },
        { description: ILike(`%${search}%`) },
      ];
    }

    const result = await dataSource.manager.findAndCount(Article, {
      skip,
      take,
      order: { created_at: "DESC" },
      where: whereClause,
    });

    res.json({ data: result[0], totalCount: result[1] } as PaginationResponse<Article>);
  },
);

articlesRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT),
    validateRequest({ body: articleUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    // The entity types leave out null for nullable columns, which a payload uses to clear a value.
    const payload = req.body as ArticleUpdatePayload as Partial<Article>;

    const storedArticle = await dataSource.manager.findOneBy(Article, { id });
    if (storedArticle == null) {
      next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
      return;
    }
    validateItemUnit({ ...storedArticle, ...payload }, "Article");

    let article: Article | null;
    try {
      if (Object.keys(payload).length > 0) await dataSource.manager.update(Article, id, payload);
      article = await dataSource.manager.findOneBy(Article, { id });
    } catch (error) {
      next(error);
      return;
    }

    if (article != null) res.json(article);
    else next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
  },
);

articlesRouter.post(
  "/",
  [
    checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT),
    validateRequest({ body: articleCreatePayload }),
  ],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const dataSource = getAppDataSource();
    const payload = req.body as ArticleCreatePayload as Omit<
      Article,
      "id" | "created_at" | "updated_at"
    >;
    validateItemUnit(payload, "Article");
    try {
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
    } catch (error) {
      next(error);
    }
  },
);

articlesRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    try {
      res.json(await dataSource.manager.delete(Article, { id }));
    } catch (error) {
      next(error);
    }
  },
);
