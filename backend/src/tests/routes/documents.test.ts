import { describe, expect, test } from "vitest";

import { InvoiceDocument, OfferDocument } from "@/db/entities/documents";
import { useTestApp } from "@/tests/api-utils";
import {
  getInvoiceDocument,
  getOfferDocument,
  getOverdueNoticeDocument,
  saveEInvoiceDocument,
} from "@/tests/factories";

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

  test("has the total amounts, for an overdue notice with its costs", async () => {
    const invoice = await saveEInvoiceDocument(app.dataSource, { id: "2026-02-01" });
    await saveEInvoiceDocument(app.dataSource, { id: "2026-02-02", client_reverse_vat: true });
    await getOverdueNoticeDocument(
      { id: "M2026-02-01", invoice_documents: [invoice], notice_costs: 5, default_interest: 1 },
      app.dataSource,
    );

    const response = await app.send("api/documents", { params: { search: "2026-02" } });

    const amounts = response.body.data.map(
      ({ id, gross_amount }: { id: string; gross_amount: number }) => [id, gross_amount],
    );
    expect(Object.fromEntries(amounts)).toEqual({
      "2026-02-01": 23.8,
      "2026-02-02": 20,
      "M2026-02-01": 29.8,
    });
    expect(response.body.data[0]).not.toHaveProperty("items");
  });
});
