import fs from "fs";
import { DataSource } from "typeorm";

import { DB_PATH } from "@/config";
import { initializeAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { Client } from "@/db/entities/client";
import { CreditNote } from "@/db/entities/credit_note";
import { InvoiceDocumentItem, OfferDocumentItem } from "@/db/entities/document_items";
import { InvoiceDocument, OfferDocument, OverdueNoticeDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { CreditNoteItem, InvoiceItem, OfferItem } from "@/db/entities/order_items";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import {
  ArticleKind,
  ClientSalutation,
  OfferStatus,
  OrderStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { ITEM_UNITS } from "@/global/units";

async function insertData(dataSource: DataSource) {
  await dataSource
    .createQueryBuilder()
    .insert()
    .into(Client)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        return {
          id: `K${index + 1}`,
          created_at: (Date.now() + 100 * index) / 1000,
          first_name: `First Name ${index + 1}`,
          last_name: `Last Name ${index + 1}`,
          salutation: ClientSalutation.mister_doctor,
          email: `email${index + 1}@local.com`,
          landline_phone: `+49 1111 ${index + 1}`,
          company_name: `Company ${index + 1}`,
          birthday: `2021-01-0${index + 1}`,
          comment: `Comment ${index + 1}`,
          mobile_phone: `+49 222 ${index + 1}`,
          postal_code: `postal code ${index + 1}`,
          city: `city ${index + 1}`,
          street_and_number: `street and number ${index + 1}`,
        };
      }),
    )
    .execute();
  await dataSource
    .createQueryBuilder()
    .insert()
    .into(Article)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        const isEven = index % 2 === 0;
        return {
          id: `Art${index + 1}`,
          created_at: (Date.now() + 100 * index) / 1000,
          kind: isEven ? ArticleKind.item : ArticleKind.heading,
          title: `Title ${index + 1}`,
          description: `Description ${index + 1}`,
          price: isEven ? 101 + index : undefined,
          unit: isEven ? ITEM_UNITS[index % ITEM_UNITS.length] : undefined,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(Order)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        const anyOrderStatus =
          Object.values(OrderStatus)[index % Object.values(OrderStatus).length];

        return {
          id: `A${index + 1}`,
          created_at: (Date.now() + 100 * index) / 1000,
          status: anyOrderStatus,
          title: `Title ${index + 1}`,
          client_id: `K${index + 1}`,
          description: `Description ${index + 1}`,
          can_have_cash_discount: true,
          discount_duration: index + 1,
          discount_percentage: index + 1,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(Offer)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        const anyOfferStatus =
          Object.values(OfferStatus)[index % Object.values(OfferStatus).length];

        return {
          order_id: `A${index + 1}`,
          status: anyOfferStatus,
          description: `Description ${index + 1}`,
          offer_date: `2021-01-0${index + 1}`,
          offer_valid_until: `2022-01-0${index + 1}`,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(OfferItem)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        const isEven = index % 2 === 0;

        return {
          offer_id: () => `(SELECT min(id) from offer where order_id='A${index + 1}')`,
          kind: isEven ? ArticleKind.item : ArticleKind.heading,
          title: `Title ${index + 1}`,
          description: `Description ${index + 1}`,
          unit: isEven ? ITEM_UNITS[index % ITEM_UNITS.length] : undefined,
          price: isEven ? 101 + index : undefined,
          amount: isEven ? index + 1 : undefined,
        };
      }),
    )
    .execute();

  // create some documents with legacy IDs
  await dataSource
    .createQueryBuilder()
    .insert()
    .into(OfferDocument)
    .values(
      Array.from(Array(2)).map((_: unknown, index: number) => {
        return {
          created_at: (Date.now() - 100 * index) / 1000,
          id: `A-2020-01-${index + 1}`,
          creation_date: `2021-01-0${index + 1}`,
          client_id: `K${index + 1}`,
          client_email: `email${index}@test.com`,
          client_company_name: `Company ${index + 1}`,
          client_first_name: `First Name ${index + 1}`,
          client_last_name: `Last Name ${index + 1}`,
          client_street_and_number: `street and number ${index + 1}`,
          client_postal_code: `postal code ${index + 1}`,
          client_city: `city ${index + 1}`,
          order_title: `Order Title ${index + 1}`,
          order_id: `A${index + 1}`,
          offer_id: () => `(SELECT min(id) from offer where order_id='A${index + 1}')`,
          offer_date: `2021-02-0${index + 1}`,
          offer_valid_until: `2021-03-0${index + 1}`,
        };
      }),
    )
    .execute();
  await dataSource
    .createQueryBuilder()
    .insert()
    .into(OfferDocument)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        return {
          created_at: (Date.now() + 100 * index) / 1000,
          id: `A2020-01-${index + 1}`,
          creation_date: `2021-01-0${index + 1}`,
          client_id: `K${index + 1}`,
          client_email: `email${index}@test.com`,
          client_company_name: `Company ${index + 1}`,
          client_first_name: `First Name ${index + 1}`,
          client_last_name: `Last Name ${index + 1}`,
          client_street_and_number: `street and number ${index + 1}`,
          client_postal_code: `postal code ${index + 1}`,
          client_city: `city ${index + 1}`,
          order_title: `Order Title ${index + 1}`,
          order_id: `A${index + 1}`,
          offer_id: () => `(SELECT min(id) from offer where order_id='A${index + 1}')`,
          offer_date: `2021-02-0${index + 1}`,
          offer_valid_until: `2021-03-0${index + 1}`,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(OfferDocumentItem)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        const isEven = index % 2 === 0;

        return {
          offer_document_id: () =>
            `(SELECT id from offer_document where id='A2020-01-${index + 1}')`,
          kind: isEven ? ArticleKind.item : ArticleKind.heading,
          title: `Title ${index + 1}`,
          description: `Description ${index + 1}`,
          unit: isEven ? ITEM_UNITS[index % ITEM_UNITS.length] : undefined,
          price: isEven ? 101 + index : undefined,
          amount: isEven ? index + 1 : undefined,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(Invoice)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        const anyPaymentStatus =
          Object.values(PaymentStatus)[index % Object.values(PaymentStatus).length];

        return {
          order_id: `A${index + 1}`,
          sub_id: String(index),
          service_dates: [`2021-01-0${index + 1}`, `2022-01-0${index + 1}`],
          invoice_date: `2023-01-0${index + 1}`,
          payment_target: `2024-01-0${index + 1}`,
          status: anyPaymentStatus,
          description: `description ${index + 1}`,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(InvoiceItem)
    .values(
      Array.from(Array(9)).flatMap((_: unknown, index: number) => {
        const isEven = index % 2 === 0;

        const item = {
          invoice_id: () => `(SELECT id from invoice where order_id='A${index + 1}')`,
          kind: isEven ? ArticleKind.item : ArticleKind.heading,
          title: `Title ${index + 1}`,
          description: `Description ${index + 1}`,
          unit: isEven ? ITEM_UNITS[index % ITEM_UNITS.length] : undefined,
          price: isEven ? 101 + index : undefined,
          amount: isEven ? index + 1 : undefined,
        };
        return isEven
          ? [item]
          : [
              item,
              {
                ...item,
                kind: ArticleKind.item,
                title: `Service ${index + 1}`,
                unit: ITEM_UNITS[index % ITEM_UNITS.length],
                price: 101 + index,
                amount: index + 1,
              },
            ];
      }),
    )
    .execute();
  await dataSource
    .createQueryBuilder()
    .insert()
    .into(InvoiceDocument)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        return {
          created_at: (Date.now() + 100 * index) / 1000,
          id: `R2020-01-${index + 1}`,
          creation_date: `2021-01-0${index + 1}`,
          client_id: `K${index + 1}`,
          client_email: `email${index}@test.com`,
          client_company_name: `Company ${index + 1}`,
          client_first_name: `First Name ${index + 1}`,
          client_last_name: `Last Name ${index + 1}`,
          client_street_and_number: `street and number ${index + 1}`,
          client_postal_code: `postal code ${index + 1}`,
          client_city: `city ${index + 1}`,
          order_title: `Order Title ${index + 1}`,
          order_id: `A${index + 1}`,
          invoice_id: () => `(SELECT id from invoice where order_id='A${index + 1}')`,
          service_dates: [`2021-01-0${index + 1}`, `2022-01-0${index + 1}`],
          payment_target: `2024-01-0${index + 1}`,
          invoice_date: `2022-01-0${index + 1}`,
          can_have_cash_discount: false,
        };
      }),
    )
    .execute();

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(InvoiceDocumentItem)
    .values(
      Array.from(Array(9)).flatMap((_: unknown, index: number) => {
        const isEven = index % 2 === 0;

        const item = {
          invoice_document_id: () =>
            `(SELECT id from invoice_document where id='R2020-01-${index + 1}')`,
          kind: isEven ? ArticleKind.item : ArticleKind.heading,
          title: `Title ${index + 1}`,
          description: `Description ${index + 1}`,
          unit: isEven ? ITEM_UNITS[index % ITEM_UNITS.length] : undefined,
          price: isEven ? 101 + index : undefined,
          amount: isEven ? index + 1 : undefined,
        };
        return isEven
          ? [item]
          : [
              item,
              {
                ...item,
                kind: ArticleKind.item,
                title: `Service ${index + 1}`,
                unit: ITEM_UNITS[index % ITEM_UNITS.length],
                price: 101 + index,
                amount: index + 1,
              },
            ];
      }),
    )
    .execute();

  for (let index = 0; index < 9; index++) {
    const anyPaymentStatus = Object.values(OverdueNoticePaymentStatus)[
      index % Object.values(OverdueNoticePaymentStatus).length
    ];
    const anyNoticeLevel =
      Object.values(OverdueNoticeLevel)[index % Object.values(OverdueNoticeLevel).length];
    const overdueNotice = await dataSource.manager.save(OverdueNotice, {
      order_id: `A${index + 1}`,
      sub_id: String(index),
      payments_until: `2021-01-0${index + 1}`,
      notice_date: `2023-01-0${index + 1}`,
      payment_target: `2024-01-0${index + 1}`,
      notice_level: anyNoticeLevel,
      payment_status: anyPaymentStatus,
      notice_costs: index + 1,
      default_interest: index + 10,
      description: `description ${index + 1}`,
    });

    await dataSource
      .createQueryBuilder()
      .relation(OverdueNotice, "invoice_documents")
      .of(overdueNotice)
      .add(`R2020-01-${index + 1}`);
  }

  await dataSource
    .createQueryBuilder()
    .insert()
    .into(OverdueNoticeDocument)
    .values(
      Array.from(Array(9)).map((_: unknown, index: number) => {
        return {
          created_at: (Date.now() + 100 * index) / 1000,
          id: `M2020-01-${index + 1}`,
          creation_date: `2021-01-0${index + 1}`,
          client_id: `K${index + 1}`,
          client_email: `email${index}@test.com`,
          client_company_name: `Company ${index + 1}`,
          client_first_name: `First Name ${index + 1}`,
          client_last_name: `Last Name ${index + 1}`,
          client_street_and_number: `street and number ${index + 1}`,
          client_postal_code: `postal code ${index + 1}`,
          client_city: `city ${index + 1}`,
          order_title: `Order Title ${index + 1}`,
          order_id: `A${index + 1}`,
          overdue_notice_id: () => `(SELECT id from overdue_notice where order_id='A${index + 1}')`,
          notice_level: OverdueNoticeLevel.first,
          notice_date: `2023-01-0${index + 1}`,
          payments_until: `2024-01-0${index + 1}`,
          payment_target: `2025-01-0${index + 1}`,
          notice_costs: index + 1,
        };
      }),
    )
    .execute();

  for (let index = 0; index < 9; index++) {
    await dataSource
      .createQueryBuilder()
      .relation(OverdueNoticeDocument, "invoice_documents")
      .of(`M2020-01-${index + 1}`)
      .add(`R2020-01-${index + 1}`);
  }

  const groupingExampleOrderId = "A1";
  const groupingExampleOffer = await dataSource.manager.save(Offer, {
    order_id: groupingExampleOrderId,
    status: OfferStatus.created,
    description: "Additional offer for grouped tab navigation",
    offer_date: "2021-02-01",
    offer_valid_until: "2022-02-01",
  });
  await dataSource.manager.save(OfferItem, {
    offer_id: groupingExampleOffer.id,
    kind: ArticleKind.item,
    title: "Grouping Example Offer Item",
    description: "Additional item for the grouped tab navigation example",
    unit: "Stk",
    price: 125,
    amount: 2,
  });

  const groupingExampleInvoice = await dataSource.manager.save(Invoice, {
    order_id: groupingExampleOrderId,
    sub_id: "grouping-example",
    service_dates: ["2021-02-01", "2022-02-01"],
    invoice_date: "2023-02-01",
    payment_target: "2024-02-01",
    status: PaymentStatus.open,
    description: "Additional invoice for grouped tab navigation",
  });
  await dataSource.manager.save(InvoiceItem, {
    invoice_id: groupingExampleInvoice.id,
    kind: ArticleKind.item,
    title: "Grouping Example Invoice Item",
    description: "Additional item for the grouped tab navigation example",
    unit: "Stk",
    price: 150,
    amount: 3,
  });

  for (const index of [1, 2]) {
    const creditNote = await dataSource.manager.save(CreditNote, {
      order_id: groupingExampleOrderId,
      credit_date: `2023-03-0${index}`,
      status: PaymentStatus.open,
      description: `Additional credit note ${index} for grouped tab navigation`,
      referenced_invoice_document_ids: ["R2020-01-1"],
    });

    await dataSource.manager.save(CreditNoteItem, {
      credit_note_id: creditNote.id,
      kind: ArticleKind.item,
      title: `Grouping Example Credit Note Item ${index}`,
      description: "Additional item for the grouped tab navigation example",
      unit: "Stk",
      price: -25 * index,
      amount: index,
    });
  }

  const client = await dataSource.manager.save(Client, {
    id: "K10",
    company_name: "Reverse Charge Example",
    street_and_number: "Example Street 1",
    postal_code: "1010",
    city: "Vienna",
    country: "AT",
    vat_id: "ATU12345678",
    reverse_vat: true,
  });
  const order = await dataSource.manager.save(Order, {
    id: "A10",
    client_id: client.id,
    title: "Reverse Charge Example",
    description: "Cross-border scaffolding rental",
    status: OrderStatus.finished,
    can_have_cash_discount: false,
  });
  const invoice = await dataSource.manager.save(Invoice, {
    order_id: order.id,
    sub_id: "reverse-charge",
    service_dates: ["2024-01-15"],
    invoice_date: "2024-01-20",
    payment_target: "2024-02-03",
    status: PaymentStatus.reminded,
    description: "Reverse-charge scaffolding rental",
  });
  const item = {
    kind: ArticleKind.item,
    title: "Scaffolding rental",
    description: "Scaffolding rental and installation",
    unit: "m2",
    amount: 10,
    price: 50,
  };
  await dataSource.manager.save(InvoiceItem, { ...item, invoice_id: invoice.id });

  const snapshot = {
    client_id: client.id,
    client_company_name: client.company_name,
    client_street_and_number: client.street_and_number,
    client_postal_code: client.postal_code,
    client_city: client.city,
    client_country: client.country,
    client_vat_id: client.vat_id,
    client_reverse_vat: client.reverse_vat,
    order_id: order.id,
    order_title: order.title,
  };
  const invoiceDocument = await dataSource.manager.save(InvoiceDocument, {
    ...snapshot,
    id: "R2024-01-01",
    creation_date: invoice.invoice_date,
    invoice_id: invoice.id,
    invoice_date: invoice.invoice_date,
    service_dates: invoice.service_dates,
    payment_target: invoice.payment_target,
    can_have_cash_discount: order.can_have_cash_discount,
  });
  await dataSource.manager.save(InvoiceDocumentItem, {
    ...item,
    invoice_document_id: invoiceDocument.id,
  });

  const overdueNotice = await dataSource.manager.save(OverdueNotice, {
    order_id: order.id,
    sub_id: "reverse-charge",
    description: "Reminder for the reverse-charge invoice",
    notice_date: "2024-02-10",
    payments_until: "2024-02-09",
    payment_target: "2024-02-24",
    notice_level: OverdueNoticeLevel.first,
    payment_status: OverdueNoticePaymentStatus.open,
    notice_costs: 10,
    default_interest: 0,
    invoice_documents: [invoiceDocument],
  });
  await dataSource.manager.save(OverdueNoticeDocument, {
    ...snapshot,
    id: "M2024-02-01",
    creation_date: overdueNotice.notice_date,
    overdue_notice_id: overdueNotice.id,
    notice_level: overdueNotice.notice_level,
    notice_date: overdueNotice.notice_date,
    payments_until: overdueNotice.payments_until,
    payment_target: overdueNotice.payment_target,
    notice_costs: overdueNotice.notice_costs,
    default_interest: overdueNotice.default_interest,
    invoice_documents: [invoiceDocument],
  });

  await insertLegacyUnitData(dataSource);
}

/**
 * Units used to be free text, so older records can hold units outside the fixed list.
 * Everything here is named "Legacy Units" to find it easily.
 */
async function insertLegacyUnitData(dataSource: DataSource) {
  const legacyItems = [
    { unit: "qm", price: 12.5, amount: 40 },
    { unit: "Stück", price: 3, amount: 25 },
    { unit: "Tage", price: 80, amount: 2 },
  ].map((item, index) => ({
    ...item,
    kind: ArticleKind.item,
    title: `Legacy Units Item ${index + 1} (${item.unit})`,
    description: `Item with the legacy unit "${item.unit}"`,
  }));

  await dataSource.manager.save(
    Article,
    legacyItems.map((item, index) => ({
      id: `Art${10 + index}`,
      kind: item.kind,
      title: `Legacy Units Article ${index + 1} (${item.unit})`,
      description: item.description,
      unit: item.unit,
      price: item.price,
    })),
  );

  const client = await dataSource.manager.save(Client, {
    id: "K11",
    company_name: "Legacy Units Example",
    street_and_number: "Legacy Street 1",
    postal_code: "12345",
    city: "Berlin",
  });
  const order = await dataSource.manager.save(Order, {
    id: "A11",
    client_id: client.id,
    title: "Legacy Units Example",
    description: "Order whose items use units from before the fixed unit list",
    status: OrderStatus.finished,
    can_have_cash_discount: false,
  });

  const offer = await dataSource.manager.save(Offer, {
    order_id: order.id,
    status: OfferStatus.created,
    description: "Legacy Units Offer",
    offer_date: "2024-03-01",
    offer_valid_until: "2024-04-01",
  });
  await dataSource.manager.save(
    OfferItem,
    legacyItems.map((item) => ({ ...item, offer_id: offer.id })),
  );

  const invoice = await dataSource.manager.save(Invoice, {
    order_id: order.id,
    sub_id: "legacy-units",
    service_dates: ["2024-03-10"],
    invoice_date: "2024-03-15",
    payment_target: "2024-03-29",
    status: PaymentStatus.open,
    description: "Legacy Units Invoice",
  });
  await dataSource.manager.save(
    InvoiceItem,
    legacyItems.map((item) => ({ ...item, invoice_id: invoice.id })),
  );

  const invoiceDocument = await dataSource.manager.save(InvoiceDocument, {
    id: "R2024-03-01",
    client_id: client.id,
    client_company_name: client.company_name,
    client_street_and_number: client.street_and_number,
    client_postal_code: client.postal_code,
    client_city: client.city,
    order_id: order.id,
    order_title: order.title,
    creation_date: invoice.invoice_date,
    invoice_id: invoice.id,
    invoice_date: invoice.invoice_date,
    service_dates: invoice.service_dates,
    payment_target: invoice.payment_target,
    can_have_cash_discount: order.can_have_cash_discount,
  });
  await dataSource.manager.save(
    InvoiceDocumentItem,
    legacyItems.map((item) => ({ ...item, invoice_document_id: invoiceDocument.id })),
  );

  const creditNote = await dataSource.manager.save(CreditNote, {
    order_id: order.id,
    credit_date: "2024-03-20",
    status: PaymentStatus.open,
    description: "Legacy Units Credit Note",
    referenced_invoice_document_ids: [invoiceDocument.id],
  });
  await dataSource.manager.save(CreditNoteItem, {
    ...legacyItems[0],
    credit_note_id: creditNote.id,
    price: -legacyItems[0].price,
    amount: 4,
  });
}

async function main() {
  const backupPath = `${DB_PATH}.backup`;

  if (fs.existsSync(DB_PATH)) {
    if (process.argv.includes("--overwrite")) {
      if (fs.existsSync(backupPath)) {
        console.log("deleting existing database backup");
        fs.unlinkSync(backupPath);
      }
      console.log("Moving the previous database to: ", backupPath);
      fs.renameSync(DB_PATH, backupPath);
    } else {
      console.log("database already exists");
      return;
    }
  }

  const dataSource = await initializeAppDataSource(DB_PATH);

  await dataSource.runMigrations({ transaction: "all" });

  await insertData(dataSource);

  console.log("Created seed database");
}

main()
  .then(() => {
    console.log("Finished creating local database");
  })
  .catch((err) => {
    try {
      fs.unlinkSync(DB_PATH);
    } catch (unlinkError) {
      console.error("Cannot remove database: ", unlinkError);
      console.error("Error: ", err);
    }
    console.error("Error: ", err);
    throw err;
  });
