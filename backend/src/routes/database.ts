import express from "express";
import { EntityTarget, ObjectLiteral } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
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

/** Shows when the newest row of each major entity was created, e.g. to check that the app is in use. */
databaseRouter.get(
  "/overview",
  checkPermissionMiddleware(UserPermissions.DATABASE_QUERY),
  async (_req: express.Request, res: express.Response<DatabaseOverviewEntry[]>) => {
    const dataSource = getAppDataSource();
    const overview = await Promise.all(
      OVERVIEW_ENTITIES.map(async (entity) => {
        const repository = dataSource.getRepository(entity);
        const result = await repository
          .createQueryBuilder("entity")
          .select("COUNT(*)", "count")
          .addSelect("MAX(entity.created_at)", "last_created_at")
          .getRawOne<{ count: number; last_created_at: number | null }>();
        return {
          table: repository.metadata.tableName,
          count: result!.count,
          last_created_at: result!.last_created_at,
        };
      }),
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(overview);
  },
);

/** The latest page load of each user, the most recent first, e.g. to see who uses the app on which device. */
databaseRouter.get(
  "/last-page-loads",
  checkPermissionMiddleware(UserPermissions.DATABASE_QUERY),
  async (_req: express.Request, res: express.Response<LastPageLoadEntry[]>) => {
    const pageLoads = await getAppDataSource()
      .getRepository(LastPageLoad)
      .find({ order: { updated_at: "DESC" } });
    res.setHeader("Cache-Control", "no-store");
    res.json(pageLoads);
  },
);
