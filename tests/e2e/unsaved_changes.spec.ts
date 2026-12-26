import { type Page, expect, test } from "@playwright/test";

import { DocumentKind } from "../../backend/src/global/types/appTypes";
import {
  getArticleListPath,
  getDocumentViewPath,
  getOrderEditPath,
  getOrderListPath,
} from "../../frontend/src/helpers/routes";

const getQuestion = (page: Page) => page.getByRole("alertdialog");

/** Opens a seeded order that no test changes, from the list, so that the back button stays in the app. */
async function openSeededOrder(page: Page) {
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill("A3");
  await page
    .getByTestId("order-card")
    .filter({ hasText: /A3 / })
    .getByLabel("Anschauen / Bearbeiten")
    .click();
  await expect(page.getByLabel("Bauvorhaben")).not.toHaveValue("");
  // the client is loaded last
  await expect(page.getByTestId("order-client-select").locator("input")).not.toHaveValue("");
}

test("closing an order asks only with unsaved changes", async ({ page }) => {
  await openSeededOrder(page);
  await page.getByTestId("order-return-button").click();
  await expect(page.getByTestId("order-create-button")).toBeVisible();

  await openSeededOrder(page);
  const title = await page.getByLabel("Bauvorhaben").inputValue();
  await page.getByLabel("Bauvorhaben").fill("changed");
  await page.getByTestId("order-return-button").click();
  await expect(getQuestion(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Weiter bearbeiten" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(getQuestion(page)).toHaveCount(0);
  await expect(page.getByLabel("Bauvorhaben")).toHaveValue("changed");

  // the navigation and the back button would lose the changes too
  await page.getByRole("menubar").getByText("Kunden").click();
  await expect(getQuestion(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(getQuestion(page)).toHaveCount(0);
  await page.goBack();
  await expect(getQuestion(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Bauvorhaben")).toHaveValue("changed");

  // undone by hand
  await page.getByLabel("Bauvorhaben").fill(title);
  await page.getByTestId("order-return-button").click();
  await expect(page.getByTestId("order-create-button")).toBeVisible();
});

test("the browser warns before a reload only with unsaved changes", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.accept();
  });
  await openSeededOrder(page);
  await page.reload();
  expect(dialogs).toEqual([]);

  await openSeededOrder(page);
  await page.getByLabel("Bauvorhaben").fill("changed");
  await page.reload();
  expect(dialogs).toEqual(["beforeunload"]);
});

test("the changes of an article stay in the list while searching", async ({ page }) => {
  await page.goto(getArticleListPath());
  const title = page.getByTestId("article-card").first().getByLabel("Titel");
  await expect(title).not.toHaveValue("");
  await title.fill("changed article");
  await page.getByTestId("article-search-input").fill("no article has this text");
  await expect(page.getByTestId("article-card")).toHaveCount(1);
  await expect(title).toHaveValue("changed article");

  await page.getByRole("menubar").getByText("Kunden").click();
  await page.getByRole("button", { name: "Ohne Speichern schließen" }).click();
  await expect(page.getByTestId("client-create-button")).toBeVisible();
});

test("the email dialog closes at once without changes and asks with changes", async ({ page }) => {
  await page.goto(getDocumentViewPath(DocumentKind.invoice, "R2020-01-1"));
  const dialog = page.getByRole("dialog", { name: "E-Mail:" });
  await page.getByRole("button", { name: "E-Mail-Versand" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "E-Mail-Versand" }).click();
  await dialog.locator("#subject").fill("changed");
  await page.keyboard.press("Escape");
  await expect(getQuestion(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(getQuestion(page)).toHaveCount(0);
  await expect(dialog.locator("#subject")).toHaveValue("changed");

  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Ohne Speichern schließen" }).click();
  await expect(dialog).toHaveCount(0);
});

test("grouped sub-orders keep their changes while another one is shown", async ({ page }) => {
  await page.goto(getOrderEditPath("A1"));
  await page.getByRole("tab", { name: "Gutschriften (2)" }).click();
  const title = page
    .getByRole("tabpanel", { name: "Gutschriften (2)" })
    .locator('[data-name="description"] input')
    .first();
  await page.getByRole("button", { name: "Gutschrift 01.03.2023" }).click();
  await title.fill("changed position");
  await page.getByRole("button", { name: "Gutschrift 02.03.2023" }).click();
  await expect(title).toHaveValue("Grouping Example Credit Note Item 2");
  await page.getByRole("button", { name: "Gutschrift 01.03.2023" }).click();
  await expect(title).toHaveValue("changed position");
  await page.getByTestId("order-return-button").click();
  await expect(getQuestion(page)).toBeVisible();
});
