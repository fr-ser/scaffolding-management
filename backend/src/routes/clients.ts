import express from "express";
import { SelectQueryBuilder } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { Order } from "@/db/entities/order";
import { ErrorCode, PaginationResponse, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";
import { validateRequest } from "@/helpers/validateRequest";
import { ClientPayload, clientPayload } from "@/schemas/clients";
import { ListQuery, listQuery } from "@/schemas/common";

export const clientsRouter = express.Router();

function validateClientTaxData(client: { reverse_vat?: unknown; vat_id?: unknown }) {
  if (client.reverse_vat && typeof client.vat_id !== "string") {
    throw new ApiError(ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED);
  }
}

clientsRouter.get(
  "/",
  [validateRequest({ query: listQuery })],
  async (req: express.Request<object, unknown, unknown, ListQuery>, res: express.Response) => {
    const { skip, take, search } = req.query;

    const dataSource = getAppDataSource();

    let baseQuery: SelectQueryBuilder<Client>;

    if (!search) {
      baseQuery = dataSource.manager.createQueryBuilder(Client, "client");
    } else {
      baseQuery = dataSource.manager.createQueryBuilder(Client, "client").where(
        // a NULL part would make the whole concatenation NULL
        "COALESCE(first_name, '') || ' ' || COALESCE(last_name, '') LIKE '%' || :search || '%' " +
          "OR company_name LIKE '%' || :search || '%'",
        { search },
      );
    }

    const result = await Promise.all([
      baseQuery.take(take).skip(skip).orderBy("created_at", "DESC").getMany(),
      baseQuery.getCount(),
    ]);

    res.json({ data: result[0], totalCount: result[1] } as PaginationResponse<Client>);
  },
);

clientsRouter.post(
  "/",
  [
    checkPermissionMiddleware(UserPermissions.CLIENTS_EDIT),
    validateRequest({ body: clientPayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const dataSource = getAppDataSource();
    const payload = req.body as ClientPayload;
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
    const results = await dataSource.manager.save(Client, client);
    res.json(results);
  },
);

clientsRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.CLIENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    try {
      const result = await dataSource.manager.delete(Client, { id });
      if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      res.json(result);
    } catch (error) {
      if (!isSQLiteConstraintError(error)) throw error;

      const ordersCount = await dataSource.manager.countBy(Order, {
        client_id: id,
      });
      if (ordersCount > 0) throw new ApiError(ErrorCode.FK_CONSTRAINT_ORDER);
      throw error;
    }
  },
);

clientsRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.CLIENTS_EDIT),
    validateRequest({ body: clientPayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const payload = req.body as ClientPayload;

    const client = await dataSource.transaction(async (manager) => {
      if (Object.keys(payload).length > 0) await manager.update(Client, id, payload);
      const updatedClient = await manager.findOneBy(Client, { id });
      if (!updatedClient) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
      validateClientTaxData(updatedClient);
      return updatedClient;
    });

    res.json(client);
  },
);

clientsRouter.get("/:id", async (req: express.Request, res: express.Response) => {
  const { id } = req.params as Record<string, string>;
  const dataSource = getAppDataSource();
  const client = await dataSource.manager.findOneBy(Client, {
    id,
  });
  if (!client) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  res.json(client);
});
