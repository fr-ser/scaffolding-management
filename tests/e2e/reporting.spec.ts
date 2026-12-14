import { type Page, expect, test } from "@playwright/test";

import { getOrderListPath, getReportingPath } from "../../frontend/src/helpers/routes";

async function createOrder(page: Page, title: string, statusLabel?: string) {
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

async function deleteOrder(page: Page, title: string) {
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByTestId("order-delete-button").click();
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
  await expect(page.getByText("Der Auftrag wurde gelöscht")).toBeVisible();
}

test("an overdue invoice is listed in the report until it is paid", async ({ page }) => {
  const title = `Payment Tracking Test ${Date.now()}`;
  await createOrder(page, title);

  await page.getByTestId("order-search-input").fill(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByLabel("Anschauen / Bearbeiten").click();
  await page.waitForURL("**/orders/**/edit");

  // Create an outstanding invoice whose payment target has passed
  await page.getByRole("button", { name: "Rechnung erstellen" }).click();
  await page.getByRole("tab", { name: "Neue Rechnung" }).click();

  await page.getByRole("button", { name: "Artikel" }).click();
  await expect(page.getByText("Artikel hinzugefügt")).toBeVisible();
  await page.getByLabel("Titel").fill("Scaffolding rental");
  await page.getByLabel("Bezeichnung").fill("Scaffolding rental description");
  const amountSection = page.locator('[data-name="amount"]');
  await amountSection.locator("input").nth(0).pressSequentially("10");
  await amountSection.getByTestId("unit-select").click();
  await page.getByRole("option", { name: "m²", exact: true }).click();
  await amountSection.locator("#price").pressSequentially("50");

  await page.getByRole("button", { name: "Leistungsdatum" }).click();
  await page.locator("#service-date-1 input").click();
  await page.locator('[data-p-today="true"]').click();

  // PrimeVue's DatePicker ignores fill(), so pick the first day of the previous month
  await page.locator("#payment-target-input input").click();
  const calendar = page.locator("#payment-target-input_panel");
  await calendar.locator(".p-datepicker-prev-button").click();
  await calendar.locator('td:not([data-p-other-month="true"]) > span', { hasText: /^1$/ }).click();

  await page.locator("#invoice-info-status").click();
  await page.getByRole("option", { name: "Ausstehend", exact: true }).click();

  await page.getByRole("button", { name: "Rechnung speichern" }).click();
  await expect(page.getByText("Eine neue Rechnung wurde erstellt.")).toBeVisible();

  // The report of overdue sub-orders lists the invoice and links to it
  await page.goto(getReportingPath());
  await expect(page.getByLabel("Überfällige Unteraufträge")).toBeChecked();
  const reportCard = page.locator(".p-card").filter({ hasText: title });
  await expect(reportCard).toHaveCount(1);
  await expect(reportCard).toContainText("Zahlungsstatus: Ausstehend");
  await reportCard.getByRole("link", { name: /Rechnung vom/ }).click();
  await page.waitForURL(/\/orders\/.+\/edit\?kind=\w+&subOrderId=\d+$/);

  // Record the payment
  await expect(page.locator("#invoice-info-status")).toContainText("Ausstehend");
  await page.locator("#invoice-info-status").click();
  await page.getByRole("option", { name: "Bezahlt", exact: true }).click();
  await page.getByRole("button", { name: "Rechnung speichern" }).click();
  await expect(page.getByText("Die Rechnungsänderung wurde gespeichert.")).toBeVisible();

  // A paid invoice is no longer overdue
  await page.goto(getReportingPath());
  // wait for the report, which still lists the overdue orders of the seed data, before checking for absence
  await expect(page.locator(".p-card").first()).toBeVisible();
  await expect(page.locator(".p-card").filter({ hasText: title })).toHaveCount(0);

  // Clean up
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByLabel("Anschauen / Bearbeiten").click();
  await page.getByRole("tab", { name: /Rechnung/ }).click();
  await page.getByRole("button", { name: "Rechnung löschen" }).click();
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
  await expect(page.getByText("Die Rechnung wurde gelöscht.")).toBeVisible();
  await deleteOrder(page, title);
});

test("an order with standing scaffolding is listed in the report", async ({ page }) => {
  const title = `Prepared Order Test ${Date.now()}`;
  await createOrder(page, title, "Aufgebaut");

  await page.goto(getReportingPath());
  await page.getByLabel("Aufgebaute Aufträge").check();
  await expect(page.locator(".p-card").filter({ hasText: title })).toHaveCount(1);

  // Once the scaffolding is taken down, the order leaves the report
  await page.locator(".p-card").filter({ hasText: title }).getByRole("link").click();
  await page.waitForURL("**/orders/**/edit");
  await page.locator("#order-status").click();
  await page.getByRole("option", { name: "Abgebaut", exact: true }).click();
  await page.getByTestId("order-save-button").click();
  await expect(page.getByText("Der Auftrag wurde gespeichert")).toBeVisible();

  await page.goto(getReportingPath());
  await page.getByLabel("Aufgebaute Aufträge").check();
  await expect(page.locator(".p-card").first()).toBeVisible();
  await expect(page.locator(".p-card").filter({ hasText: title })).toHaveCount(0);

  await deleteOrder(page, title);
});
