import { expect, test } from "@playwright/test";

import {
  createOrder,
  deleteDocument,
  deleteOrder,
  deleteSubOrder,
  issueDocument,
  openOrder,
  uniqueTitle,
} from "./helpers";

test("add line items from inventory, manually, and as a heading", async ({ page }) => {
  const title = uniqueTitle("Line Items Test");
  await createOrder(page, title);
  await openOrder(page, title);

  // Create an offer as the document vehicle for this test
  await page.getByRole("button", { name: "Angebot erstellen" }).click();
  await page.getByRole("tab", { name: "Neues Angebot" }).click();

  // Add line item 1: select an existing article from inventory
  await page.getByRole("button", { name: "Artikel" }).click();
  await expect(page.getByText("Artikel hinzugefügt")).toBeVisible();
  await page.locator("button:has(.pi-search)").first().click();
  const articlePickerDialog = page.getByRole("dialog", { name: "Artikel" });
  await expect(articlePickerDialog).toBeVisible();
  await articlePickerDialog.getByPlaceholder("Suche").fill("Art1");
  await expect(articlePickerDialog.getByText("Art1 - Title 1")).toBeVisible();
  await articlePickerDialog.getByText("Art1 - Title 1").click();
  // Unit and price are auto-filled from inventory; set quantity manually
  await page.locator('[data-name="amount"]').first().locator("input").nth(0).pressSequentially("3");

  // Add line item 2: manually entered item not from inventory
  await page.getByRole("button", { name: "Artikel" }).click();
  await expect(page.getByText("Artikel hinzugefügt").first()).toBeVisible();
  // nth(1): index 0 = Art1, index 1 = this item, index 2 = auto-note (disabled, always last)
  const item2DescSection = page.locator('[data-name="description"]').nth(1);
  await item2DescSection.locator("input").fill("Custom scaffolding item");
  await item2DescSection.locator("textarea").fill("Custom scaffolding item description");
  const item2AmountSection = page.locator('[data-name="amount"]').nth(1);
  await item2AmountSection.locator("input").nth(0).pressSequentially("5");
  // the unit can only be picked from the fixed list, searching narrows it down
  await item2AmountSection.getByTestId("unit-select").click();
  await page.getByRole("searchbox").fill("stk");
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.getByRole("option", { name: "Stk", exact: true }).click();
  await item2AmountSection.getByLabel("Preis").pressSequentially("25");

  // Add line item 3: heading/note (no amount fields)
  await page.getByRole("button", { name: "Hinweis" }).click();
  await expect(page.getByText("Hinweis hinzugefügt").first()).toBeVisible();
  // nth(2): index 0 = Art1, index 1 = custom item, index 2 = this heading, index 3 = auto-note
  const item3DescSection = page.locator('[data-name="description"]').nth(2);
  await item3DescSection.locator("input").fill("Section heading");
  await item3DescSection.locator("textarea").fill("Additional notes for this section");

  // Save and generate a document to confirm all three item types persist correctly
  await page.getByRole("button", { name: "Angebot speichern" }).click();
  await expect(page.getByText("Ein neues Angebot wurde erstellt.")).toBeVisible();

  await issueDocument(page);

  await deleteDocument(page, title, /Angebot - A/);
  await deleteSubOrder(page, title, "Angebot");
  await deleteOrder(page, title);
});
