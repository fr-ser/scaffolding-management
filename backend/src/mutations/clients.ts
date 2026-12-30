import { getAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { ClientPayload } from "@/schemas/clients";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

function validateClientTaxData(client: { reverse_vat?: unknown; vat_id?: unknown }) {
  if (client.reverse_vat && typeof client.vat_id !== "string") {
    throw new ApiError(ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED);
  }
}

export async function createClient(payload: ClientPayload): Promise<Client> {
  const dataSource = getAppDataSource();
  validateClientTaxData({
    reverse_vat: payload.reverse_vat ?? false,
    vat_id: payload.vat_id,
  });
  const maxId = await dataSource.manager.query(
    "SELECT max(cast(substr(id,2) as integer)) as max_id from client",
  );
  const client = dataSource.manager.create(Client, {
    ...payload,
    id: `K${maxId[0].max_id + 1}`,
  });
  return await dataSource.manager.save(Client, client);
}

export async function updateClient(id: string, payload: ClientPayload): Promise<Client> {
  const dataSource = getAppDataSource();

  const client = await dataSource.transaction(async (manager) => {
    if (Object.keys(payload).length > 0) await manager.update(Client, id, payload);
    const updatedClient = await manager.findOneBy(Client, { id });
    if (!updatedClient) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    validateClientTaxData(updatedClient);
    return updatedClient;
  });

  return client;
}
