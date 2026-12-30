import { In, Not } from "typeorm";

import { getAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { PaginationResponse } from "@/global/types/backendTypes";
import { ListQuery } from "@/schemas/common";

import { everyWordContained, getClientNameColumns } from "./search";
import { createSimilarSearch } from "./similar";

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
    const { condition, parameters } = everyWordContained(getClientNameColumns("client"), search);
    query.where(condition, parameters);
  }
  const [data, totalCount] = await query.getManyAndCount();
  return { data, totalCount };
}

/** Clients whose name is spelled or sounds like the search text, besides those that are found already. */
export async function findSimilarClients(search: string, foundIds: string[], limit: number) {
  const clients = await getAppDataSource().manager.find(Client, {
    select: {
      id: true,
      first_name: true,
      last_name: true,
      company_name: true,
      street_and_number: true,
      city: true,
    },
    where: { id: Not(In(foundIds)) },
    order: { created_at: "DESC" },
  });
  const find = createSimilarSearch(clients, ({ first_name, last_name, company_name }) =>
    [first_name, last_name, company_name].join(" "),
  );
  return find(search, { limit, besideFound: foundIds.length > 0 });
}

export function findClient(id: string): Promise<Client | null> {
  return getAppDataSource().manager.findOneBy(Client, { id });
}
