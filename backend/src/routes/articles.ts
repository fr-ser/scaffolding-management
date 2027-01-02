import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import { createArticle, deleteArticle, updateArticle } from "@/mutations/articles";
import { findArticles } from "@/queries/articles";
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
    res.json(await updateArticle(id, req.body as ArticleUpdatePayload));
  },
);

articlesRouter.post(
  "/",
  [
    checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT),
    validateRequest({ body: articleCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    res.json(await createArticle(req.body as ArticleCreatePayload));
  },
);

articlesRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.ARTICLES_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    res.json(await deleteArticle(id));
  },
);
