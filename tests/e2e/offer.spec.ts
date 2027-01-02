import { expect, test } from "@playwright/test";

import {
  addLineItem,
  createOrder,
  deleteDocument,
  deleteOrder,
  deleteSubOrder,
  issueDocument,
  openOrder,
  uniqueTitle,
} from "./helpers";

test("create, issue document for, and delete an offer", async ({ page }) => {
  const title = uniqueTitle("Offer Test");
  await createOrder(page, title);
  await openOrder(page, title);

  await page.getByRole("button", { name: "Angebot erstellen" }).click();
  await page.getByRole("tab", { name: "Neues Angebot" }).click();
  await addLineItem(page);
  await page.getByRole("button", { name: "Angebot speichern" }).click();
  await expect(page.getByText("Ein neues Angebot wurde erstellt.")).toBeVisible();
  await expect(page.getByRole("tab", { name: /Angebot / })).toBeVisible();

  // A second offer can be created for the same order without leaving the page
  await page.getByRole("button", { name: "Angebot erstellen" }).click();
  await page.getByRole("tab", { name: "Neues Angebot" }).click();
  await page.getByRole("button", { name: "Angebot speichern" }).click();
  // the message about the first offer can still be there
  await expect(page.getByText("Ein neues Angebot wurde erstellt.").last()).toBeVisible();
  await expect(page.getByRole("tab", { name: /Angebot / })).toHaveCount(2);

  await issueDocument(page);
  // the form that is already open shows the new status too
  await expect(page.locator("[id$='offer-status']:visible")).toContainText("Ausgestellt");
  await expect(page.getByRole("tab", { name: /^Angebot Nr\. A\d/ })).toBeVisible();

  // Navigate to the document and verify it is accessible
  await page.getByRole("button", { name: "Link zum Dokument" }).click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText("Angebot", { exact: true })).toBeVisible();

  await deleteDocument(page, title, /Angebot - A/);
  await deleteSubOrder(page, title, "Angebot");
  await deleteOrder(page, title);
});
