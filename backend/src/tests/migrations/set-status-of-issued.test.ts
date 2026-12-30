import { expect, test } from "vitest";

import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { OfferStatus, PaymentStatus } from "@/global/types/appTypes";
import { AddAssistantWriteAccess1796000000000 } from "@/migrations/1796000000000-add-assistant-write-access";
import { SetStatusOfIssued1797000000000 } from "@/migrations/1797000000000-set-status-of-issued";
import { useMigratedDatabase } from "@/tests/db";
import { getInvoice, getInvoiceDocument, getOffer, getOfferDocument } from "@/tests/factories";

const database = useMigratedDatabase(AddAssistantWriteAccess1796000000000);

test("sets the status of issued offers and invoices, but only if it was never set", async () => {
  const { dataSource } = database;
  const cases = [
    { isIssued: true, offer: OfferStatus.initial, invoice: PaymentStatus.initial },
    { isIssued: false, offer: OfferStatus.initial, invoice: PaymentStatus.initial },
    { isIssued: true, offer: OfferStatus.confirmed, invoice: PaymentStatus.paid },
  ];
  for (const [index, { isIssued, ...status }] of cases.entries()) {
    const offer = await getOffer({ status: status.offer }, dataSource);
    const invoice = await getInvoice({ status: status.invoice }, dataSource);
    if (!isIssued) continue;
    await getOfferDocument(
      { id: `A2026-01-0${index}`, order_id: offer.order_id, offer_id: offer.id },
      dataSource,
    );
    await getInvoiceDocument(
      { id: `2026-01-0${index}`, order_id: invoice.order_id, invoice_id: invoice.id },
      dataSource,
    );
  }

  const queryRunner = dataSource.createQueryRunner();
  await new SetStatusOfIssued1797000000000().up(queryRunner);
  await queryRunner.release();

  const order = { id: "ASC" } as const;
  const offers = await dataSource.manager.find(Offer, { order });
  const invoices = await dataSource.manager.find(Invoice, { order });
  expect(offers.map(({ status }) => status)).toEqual(["Ausgestellt", "-", "Bestätigt"]);
  expect(invoices.map(({ status }) => status)).toEqual(["Ausstehend", "-", "Bezahlt"]);
});
