import { expect, test } from "@playwright/test";

import {
  addLineItem,
  createInvoice,
  createOrder,
  deleteDocument,
  deleteOrder,
  deleteSubOrder,
  issueDocument,
  openOrder,
  uniqueTitle,
} from "./helpers";

test("create, issue document for, and delete a credit note", async ({ page }) => {
  const title = uniqueTitle("Credit Note Test");
  await createOrder(page, title);
  await openOrder(page, title);

  // A credit note references an issued invoice
  await createInvoice(page);
  await issueDocument(page);

  await page.getByRole("button", { name: "Gutschrift erstellen" }).click();
  await page.getByRole("tab", { name: "Neue Gutschrift" }).click();
  await page.locator("[id$='referenced-invoices']").click();
  await page.getByRole("option").first().click();
  await page.keyboard.press("Escape");
  await addLineItem(page, page.getByRole("tabpanel", { name: "Neue Gutschrift" }));
  await page.getByRole("button", { name: "Gutschrift speichern" }).click();
  await expect(page.getByText("Eine neue Gutschrift wurde erstellt.")).toBeVisible();

  await issueDocument(page);
  await expect(page.getByRole("tab", { name: /^Gutschrift Nr\. G\d/ })).toBeVisible();
  // a credit note can be issued only once
  await expect(page.getByTestId("create-document-button").filter({ visible: true })).toBeDisabled();

  // Navigate to the document and verify it shows the credit note type label
  await page.getByRole("button", { name: "Link zum Dokument" }).last().click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText("Gutschrift", { exact: true })).toBeVisible();
  await expect(page.getByText(/Rechnung .* vom/)).toBeVisible();

  await deleteDocument(page, title, /Gutschrift - G/);
  await deleteSubOrder(page, title, "Gutschrift");
  await deleteDocument(page, title, /Rechnung -/);
  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});
