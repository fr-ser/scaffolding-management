import { EntityTarget, In } from "typeorm";

import { getAppDataSource } from "@/db";
import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument, PaginationResponse } from "@/global/types/backendTypes";
import { getDocumentTotals } from "@/helpers/documentTotals";
import { documentKinds, documentTables, findDocuments } from "@/helpers/documents";

import { contains, everyWordContained, getSearchPattern } from "./search";

type FoundDocument = AnyDocument & {
  /** The total amount including the VAT, and for an overdue notice its costs. */
  gross_amount: number;
};

interface DocumentSearch {
  skip?: number;
  take: number;
  search?: string;
  clientId?: string;
  kinds?: DocumentKind[];
  /** Only the documents of these orders. */
  orderIds?: string[];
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
  orderIds,
}: DocumentSearch): Promise<PaginationResponse<FoundDocument>> {
  const results = await Promise.all(
    kinds.map(async (kind) => {
      const { entity } = documentTables[kind];
      const query = getAppDataSource()
        .manager.createQueryBuilder(entity as EntityTarget<AnyDocument["document"]>, "document")
        .orderBy("created_at", "DESC")
        .take(skip + take);
      if (search) {
        const words = everyWordContained(
          ["order_title", "client_first_name", "client_last_name", "client_company_name"],
          search,
        );
        query.andWhere(`(${contains("id")} OR ${words.condition})`, {
          search: getSearchPattern(search),
          ...words.parameters,
        });
      }
      if (clientId) query.andWhere("client_id = :clientId", { clientId });
      if (orderIds) query.andWhere("order_id IN (:...orderIds)", { orderIds });

      const [documents, count] = await query.getManyAndCount();
      return { count, data: documents.map((document) => ({ kind, document }) as AnyDocument) };
    }),
  );
  const page = results
    .flatMap(({ data }) => data)
    .sort((a, b) => b.document.created_at - a.document.created_at)
    .slice(skip, skip + take);
  const grossAmounts = await getGrossAmounts(page);
  return {
    data: page.map((found) => ({ ...found, gross_amount: grossAmounts.get(getKey(found))! })),
    totalCount: results.reduce((sum, { count }) => sum + count, 0),
  };
}

const getKey = ({ kind, document }: AnyDocument) => `${kind} ${document.id}`;

/** The amounts by the key of the document. */
async function getGrossAmounts(documents: AnyDocument[]): Promise<Map<string, number>> {
  const withItems = await Promise.all(
    documentKinds.map((kind) => {
      const ids = documents
        .filter((found) => found.kind === kind)
        .map(({ document }) => document.id);
      return ids.length > 0 ? findDocuments(getAppDataSource(), kind, { id: In(ids) }) : [];
    }),
  );
  return new Map(
    withItems.flat().map((found) => {
      const totals = getDocumentTotals(found);
      return [getKey(found), "gross" in totals ? totals.gross : totals.amountDue];
    }),
  );
}
