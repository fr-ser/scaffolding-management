import { type Locator, type Page, expect } from "@playwright/test";

import { getDocumentListPath, getOrderListPath } from "../../frontend/src/helpers/routes";

/** A title that no other test or seed record uses, to find the records of a test. */
export function uniqueTitle(prefix: string) {
  return `${prefix} ${Date.now()}`;
}

export async function confirm(page: Page) {
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
}

/** Creates an order for the seeded client "Company 1". */
export async function createOrder(page: Page, title: string, statusLabel?: string) {
  await page.goto(getOrderListPath());
  await page.getByTestId("order-create-button").click();
  await page.getByLabel("Bauvorhaben").fill(title);
  if (statusLabel) {
    await page.locator("#order-status").click();
    await page.getByRole("option", { name: statusLabel, exact: true }).click();
  }
  await page.getByTestId("order-client-select").locator("input").fill("Company 1");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.getByRole("option").first().click();
  await page.getByTestId("order-save-button").click();
  await expect(page.getByText("Ein neuer Auftrag wurde erstellt")).toBeVisible();
}

export async function openOrder(page: Page, title: string) {
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill(title);
  // toHaveCount retries, which absorbs the debounce of the search
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByLabel("Anschauen / Bearbeiten").click();
  await page.waitForURL("**/orders/**/edit");
}

export async function deleteOrder(page: Page, title: string) {
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByTestId("order-delete-button").click();
  await confirm(page);
  await expect(page.getByText("Der Auftrag wurde gelöscht")).toBeVisible();
}

/** Adds an item of 10 m² for 50 € to the sub-order shown in `container`. */
export async function addLineItem(page: Page, container: Page | Locator = page) {
  await page.getByRole("button", { name: "Artikel" }).click();
  await expect(page.getByText("Artikel hinzugefügt").first()).toBeVisible();
  // By ID, as the labels of several open sub-orders point to the first element with the ID.
  // The new item comes before the automatic rental note of offers and invoices.
  await container.locator("#titel").first().fill("Scaffolding work");
  await container.locator("#text").first().fill("Scaffolding work description");
  const amountSection = container.locator('[data-name="amount"]');
  await amountSection.locator("input").nth(0).pressSequentially("10");
  await amountSection.getByTestId("unit-select").click();
  await page.getByRole("option", { name: "m²", exact: true }).click();
  await amountSection.locator("#price").pressSequentially("50");
}

/** Fills a new invoice of the open order with an item and today as service date. */
export async function fillNewInvoice(page: Page) {
  await page.getByRole("button", { name: "Rechnung erstellen" }).click();
  await page.getByRole("tab", { name: "Neue Rechnung" }).click();
  await addLineItem(page);
  // PrimeVue's DatePicker ignores fill(), so pick the day in the calendar
  await page.getByRole("button", { name: "Leistungsdatum" }).click();
  await page.locator("#service-date-1 input").click();
  await page.locator('[data-p-today="true"]').click();
}

export async function createInvoice(page: Page) {
  await fillNewInvoice(page);
  await page.getByRole("button", { name: "Rechnung speichern" }).click();
  await expect(page.getByText("Eine neue Rechnung wurde erstellt.")).toBeVisible();
}

/** Issues the document of the shown sub-order. */
export async function issueDocument(page: Page) {
  await page.getByRole("button", { name: "Dokument Erstellen" }).click();
  await confirm(page);
  await expect(page.getByText("Ein Dokumente wurde erstellt:").last()).toBeVisible();
}

/** Finds the only document of the given kind (e.g. `/Rechnung -/`) of an order in the list. */
export async function findDocument(page: Page, orderTitle: string, kind: RegExp) {
  await page.goto(getDocumentListPath());
  await page.getByPlaceholder("Suche").fill(orderTitle);
  await expect(page.getByText(kind)).toHaveCount(1);
  return page.getByText(kind).locator("../..");
}

export async function deleteDocument(page: Page, orderTitle: string, kind: RegExp) {
  const card = await findDocument(page, orderTitle, kind);
  await card.getByRole("button", { name: "Löschen" }).click();
  await confirm(page);
  await expect(page.getByText("Das Dokument wurde gelöscht")).toBeVisible();
}

const subOrderDeletedMessages = {
  Angebot: "Das Angebot wurde gelöscht.",
  Rechnung: "Die Rechnung wurde gelöscht.",
  Gutschrift: "Die Gutschrift wurde gelöscht.",
  Mahnung: "Die Mahnung wurde gelöscht.",
};

/** Deletes the first sub-order of the given kind of an order. */
export async function deleteSubOrder(
  page: Page,
  orderTitle: string,
  kind: keyof typeof subOrderDeletedMessages,
) {
  await openOrder(page, orderTitle);
  await page
    .getByRole("tab", { name: new RegExp(kind) })
    .first()
    .click();
  await page.getByRole("button", { name: `${kind} löschen` }).click();
  await confirm(page);
  await expect(page.getByText(subOrderDeletedMessages[kind])).toBeVisible();
}
