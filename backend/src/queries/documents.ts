import { EntityTarget } from "typeorm";

import { getAppDataSource } from "@/db";
import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument, PaginationResponse } from "@/global/types/backendTypes";
import { documentKinds, documentTables } from "@/helpers/documents";

import { contains, getSearchPattern } from "./search";

interface DocumentSearch {
  skip?: number;
  take: number;
  search?: string;
  clientId?: string;
  kinds?: DocumentKind[];
}

/**
 * The documents of all given kinds without their items, the newest first.
 * Each kind has its own table, so every table returns all rows up to the end of the page, which are then merged.
 */
export async function searchDocuments({
  skip = 0,
  take,
  search,
  clientId,
  kinds = documentKinds,
}: DocumentSearch): Promise<PaginationResponse<AnyDocument>> {
  const results = await Promise.all(
    kinds.map(async (kind) => {
      const { entity } = documentTables[kind];
      const query = getAppDataSource()
        .manager.createQueryBuilder(entity as EntityTarget<AnyDocument["document"]>, "document")
        .orderBy("created_at", "DESC")
        .take(skip + take);
      if (search) {
        query.andWhere(`(${contains("id")} OR ${contains("order_title")})`, {
          search: getSearchPattern(search),
        });
      }
      if (clientId) query.andWhere("client_id = :clientId", { clientId });

      const [documents, count] = await query.getManyAndCount();
      return { count, data: documents.map((document) => ({ kind, document }) as AnyDocument) };
    }),
  );
  return {
    data: results
      .flatMap(({ data }) => data)
      .sort((a, b) => b.document.created_at - a.document.created_at)
      .slice(skip, skip + take),
    totalCount: results.reduce((sum, { count }) => sum + count, 0),
  };
}
