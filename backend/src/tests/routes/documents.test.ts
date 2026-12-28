import { describe, expect, test } from "vitest";

import { InvoiceDocument, OfferDocument } from "@/db/entities/documents";
import { useTestApp } from "@/tests/api-utils";
import { getInvoiceDocument, getOfferDocument } from "@/tests/factories";

describe("document list", () => {
  const app = useTestApp();

  test("merges the documents of all kinds by their creation, newest first", async () => {
    const { manager } = app.dataSource;
    await getOfferDocument({ id: "A2026-01-01" }, app.dataSource);
    await getInvoiceDocument({ id: "2026-01-01" }, app.dataSource);
    await getOfferDocument({ id: "A2026-01-02" }, app.dataSource);
    // the database sets the creation itself, so the order is set afterwards
    await manager.update(OfferDocument, "A2026-01-01", { created_at: 4000000001 });
    await manager.update(InvoiceDocument, "2026-01-01", { created_at: 4000000002 });
    await manager.update(OfferDocument, "A2026-01-02", { created_at: 4000000003 });

    const ids = async (query: string) => {
      const response = await app.send(`api/documents?${query}`);
      return response.body.data.map(({ id }: { id: string }) => id);
    };

    expect(await ids("take=2")).toEqual(["A2026-01-02", "2026-01-01"]);
    expect(await ids("search=2026-01-01")).toEqual(["2026-01-01", "A2026-01-01"]);
  });
});
