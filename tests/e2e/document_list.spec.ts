import { expect, test } from "@playwright/test";

import { getOrderListPath } from "../../frontend/src/helpers/routes";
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
  // besides the title, the client, date and amount tell similar documents apart
  await expect(card).toContainText(/ · \d\d\.\d\d\.\d{4} · [\d.]+,\d\d €/);
  const number = /Rechnung - (\S+)/.exec(await card.innerText())![1];
  await card.getByRole("button", { name: "Anschauen" }).click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText("Rechnung", { exact: true })).toBeVisible();

  // The order is found by the number of its invoice
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill(number);
  await expect(page.getByTestId("order-card").filter({ hasText: title })).toHaveCount(1);

  await deleteDocument(page, title, /Rechnung -/);
  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});
