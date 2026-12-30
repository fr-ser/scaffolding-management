import { expect, test } from "@playwright/test";

import { getReportingPath } from "../../frontend/src/helpers/routes";
import {
  createOrder,
  deleteOrder,
  deleteSubOrder,
  fillNewInvoice,
  openOrder,
  uniqueTitle,
} from "./helpers";

test("an overdue invoice is listed in the report until it is paid", async ({ page }) => {
  const title = uniqueTitle("Payment Tracking Test");
  await createOrder(page, title);
  await openOrder(page, title);

  // Create an outstanding invoice whose payment target has passed
  await fillNewInvoice(page);
  // PrimeVue's DatePicker ignores fill(), so pick the first day of the previous month
  await page.getByLabel("Zahlungsziel").click();
  // the one of the service date may still be closing
  const calendar = page.locator(".p-datepicker-panel").last();
  await calendar.locator(".p-datepicker-prev-button").click();
  await calendar.locator('td:not([data-p-other-month="true"]) > span', { hasText: /^1$/ }).click();

  await page.locator("[id$='invoice-info-status']").click();
  await page.getByRole("option", { name: "Ausstehend", exact: true }).click();

  await page.getByRole("button", { name: "Rechnung speichern" }).click();
  await expect(page.getByText("Eine neue Rechnung wurde erstellt.")).toBeVisible();

  // The report of overdue sub-orders lists the invoice and links to it
  await page.goto(getReportingPath());
  await expect(page.getByLabel("Überfällige Unteraufträge")).toBeChecked();
  const reportCard = page.locator(".p-card").filter({ hasText: title });
  await expect(reportCard).toHaveCount(1);
  await expect(reportCard).toContainText("Zahlungsstatus: Ausstehend");

  // The report of open invoices lists it too, with the longest overdue ones first
  await page.getByLabel("Offene Rechnungen").check();
  const openInvoice = page.getByTestId("open-invoice").filter({ hasText: "Ohne Dokument" }).first();
  await expect(openInvoice).toContainText(/\d+ Tage überfällig/);
  await expect(page).toHaveURL(/report=openInvoices/);
  await page.reload();
  await expect(page.getByLabel("Offene Rechnungen")).toBeChecked();

  await page.getByLabel("Überfällige Unteraufträge").check();
  await reportCard.getByRole("link", { name: /Rechnung vom/ }).click();
  await page.waitForURL(/\/orders\/.+\/edit\?kind=\w+&subOrderId=\d+$/);

  // Record the payment
  await expect(page.locator("[id$='invoice-info-status']")).toContainText("Ausstehend");
  await page.locator("[id$='invoice-info-status']").click();
  await page.getByRole("option", { name: "Bezahlt", exact: true }).click();
  await page.getByRole("button", { name: "Rechnung speichern" }).click();
  await expect(page.getByText("Die Rechnungsänderung wurde gespeichert.")).toBeVisible();

  // A paid invoice is no longer overdue
  await page.goto(getReportingPath());
  // wait for the report, which still lists the overdue orders of the seed data, before checking for absence
  await expect(page.locator(".p-card").first()).toBeVisible();
  await expect(page.locator(".p-card").filter({ hasText: title })).toHaveCount(0);

  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});

test("an order with standing scaffolding is listed in the report", async ({ page }) => {
  const title = uniqueTitle("Prepared Order Test");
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
