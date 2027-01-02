import { expect, test } from "@playwright/test";

import {
  createInvoice,
  createOrder,
  deleteDocument,
  deleteOrder,
  deleteSubOrder,
  issueDocument,
  openOrder,
  uniqueTitle,
} from "./helpers";

test("create, issue document for, and delete an overdue notice", async ({ page }) => {
  const title = uniqueTitle("Overdue Notice Test");
  await createOrder(page, title);
  await openOrder(page, title);

  // An overdue notice references an issued invoice
  await createInvoice(page);
  await issueDocument(page);

  await page.getByRole("button", { name: "Mahnung erstellen" }).click();
  await page.getByRole("tab", { name: "Neue Mahnung" }).click();
  await page.getByRole("button", { name: "Rechnung hinzufügen" }).click();
  const invoiceDialog = page.getByRole("dialog");
  // Wait for invoice documents to load, then click the first one
  await expect(invoiceDialog.locator(".cursor-pointer").first()).toBeVisible();
  await invoiceDialog.locator(".cursor-pointer").first().click();
  await page.getByRole("button", { name: "Mahnung speichern" }).click();
  await expect(page.getByText("Eine neue Mahnung wurde erstellt.")).toBeVisible();

  // Regression check: after the create-triggered remount/refetch, the invoice
  // linked during creation must still be listed (previously required a second save)
  await expect(page.getByText("Nummer:")).toBeVisible();

  await issueDocument(page);
  await expect(page.getByRole("tab", { name: /^Mahnung Nr\. M\d/ })).toBeVisible();

  // Navigate to the document and verify it is accessible
  await page.getByRole("button", { name: "Link zum Dokument" }).last().click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText(/Mahnung/)).toBeVisible();

  // The overdue notice references the invoice document, so it goes first
  await deleteDocument(page, title, /Mahnung - M/);
  await deleteSubOrder(page, title, "Mahnung");
  await deleteDocument(page, title, /Rechnung -/);
  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});
