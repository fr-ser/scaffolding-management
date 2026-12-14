import { expect, test } from "@playwright/test";

import {
  createInvoice,
  createOrder,
  deleteDocument,
  deleteOrder,
  deleteSubOrder,
  findDocument,
  issueDocument,
  openOrder,
  uniqueTitle,
} from "./helpers";

test("view a document from the document list", async ({ page }) => {
  const title = uniqueTitle("Document List Test");
  await createOrder(page, title);
  await openOrder(page, title);
  await createInvoice(page);
  await issueDocument(page);

  const card = await findDocument(page, title, /Rechnung -/);
  await card.getByRole("button", { name: "Anschauen" }).click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText("Rechnung", { exact: true })).toBeVisible();

  await deleteDocument(page, title, /Rechnung -/);
  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});
