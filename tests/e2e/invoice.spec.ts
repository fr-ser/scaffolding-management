import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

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

test("create, issue document for, and delete an invoice", async ({ page }) => {
  const title = uniqueTitle("Invoice Test");
  await createOrder(page, title);
  await openOrder(page, title);

  await createInvoice(page);
  await issueDocument(page);
  await expect(page.getByRole("tab", { name: /^Rechnung Nr\. \d/ })).toBeVisible();

  // Navigate to the document and verify it is accessible
  await page.getByRole("button", { name: "Link zum Dokument" }).click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText("Rechnung", { exact: true })).toBeVisible();

  // Download the invoice as an e-invoice PDF
  const documentId = page.url().split("/").pop();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "E-Rechnung speichern" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`${documentId}_ZUGFeRD.pdf`);
  const pdfContent = await readFile(await download.path());
  expect(pdfContent.subarray(0, 5).toString()).toBe("%PDF-");
  // ZUGFeRD invoices embed the XML invoice data as an attachment
  expect(pdfContent.includes("factur-x.xml")).toBe(true);

  await deleteDocument(page, title, /Rechnung -/);
  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});
