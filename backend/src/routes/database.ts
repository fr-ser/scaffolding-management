import express from "express";
import { EntityTarget, ObjectLiteral } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { AssistantConnection } from "@/db/entities/assistant_connection";
import { Client } from "@/db/entities/client";
import { CreditNote } from "@/db/entities/credit_note";
import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { LastPageLoad } from "@/db/entities/last_page_load";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import {
  DatabaseOverviewEntry,
  LastPageLoadEntry,
  UserPermissions,
} from "@/global/types/backendTypes";

/** The major entities in the order of the business flow; their line items are left out. */
const OVERVIEW_ENTITIES: EntityTarget<ObjectLiteral>[] = [
  Client,
  Article,
  Order,
  Offer,
  Invoice,
  CreditNote,
  OverdueNotice,
  OfferDocument,
  InvoiceDocument,
  CreditNoteDocument,
  OverdueNoticeDocument,
];

export const databaseRouter = express.Router();

/** Shows when a row of each major entity was last created or changed, e.g. to check that the app is in use. */
databaseRouter.get(
  "/overview",
  checkPermissionMiddleware(UserPermissions.DATABASE_OVERVIEW_VIEW),
  async (_req: express.Request, res: express.Response<DatabaseOverviewEntry[]>) => {
    const dataSource = getAppDataSource();
    const overview = await Promise.all(
      OVERVIEW_ENTITIES.map(async (entity) => {
        const repository = dataSource.getRepository(entity);
        const result = await repository
          .createQueryBuilder("entity")
          .select("COUNT(*)", "count")
          .addSelect("MAX(entity.updated_at)", "last_updated_at")
          .getRawOne<Omit<DatabaseOverviewEntry, "table">>();
        return {
          table: repository.metadata.tableName,
          count: result!.count,
          last_updated_at: result!.last_updated_at,
        };
      }),
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(overview);
  },
);

/**
 * The latest page load of each user, the most recent first, e.g. to see who uses the app on which device,
 * with the latest use of their AI assistants, which load no pages.
 */
databaseRouter.get(
  "/last-page-loads",
  checkPermissionMiddleware(UserPermissions.DATABASE_OVERVIEW_VIEW),
  async (_req: express.Request, res: express.Response<LastPageLoadEntry[]>) => {
    const dataSource = getAppDataSource();
    const [pageLoads, connections] = await Promise.all([
      dataSource.getRepository(LastPageLoad).find({ order: { updated_at: "DESC" } }),
      dataSource.getRepository(AssistantConnection).find({
        select: { user_name: true, client_name: true, last_use: true },
        order: { last_use: "ASC" },
      }),
    ]);
    // a user can connect several assistants: the last used one replaces the others
    const lastUses = new Map(
      connections.map(({ user_name, client_name, last_use }) => [
        user_name,
        { client_name, last_use },
      ]),
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(
      pageLoads.map((pageLoad) => ({
        ...pageLoad,
        last_assistant_use: lastUses.get(pageLoad.user_name) ?? null,
      })),
    );
  },
);
