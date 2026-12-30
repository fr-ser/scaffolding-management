import { getAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { PaginationResponse } from "@/global/types/backendTypes";
import { ListQuery } from "@/schemas/common";

import { contains, getSearchPattern } from "./search";

// Shared by the API and the tools of the AI assistants.

export async function findClients({
  skip,
  take,
  search,
}: ListQuery): Promise<PaginationResponse<Client>> {
  const query = getAppDataSource()
    .manager.createQueryBuilder(Client, "client")
    .take(take)
    .skip(skip)
    .orderBy("created_at", "DESC");
  if (search) {
    query.where(
      // a NULL part would make the whole concatenation NULL
      `${contains("COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')")} OR ${contains("company_name")}`,
      { search: getSearchPattern(search) },
    );
  }
  const [data, totalCount] = await query.getManyAndCount();
  return { data, totalCount };
}

export function findClient(id: string): Promise<Client | null> {
  return getAppDataSource().manager.findOneBy(Client, { id });
}
