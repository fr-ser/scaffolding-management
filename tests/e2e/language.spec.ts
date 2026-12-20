import { type Page, expect, test } from "@playwright/test";

import { getClientListPath, getDocumentListPath } from "../../frontend/src/helpers/routes";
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

async function chooseLanguage(page: Page, language: string) {
  await page.getByTestId("language-select").click();
  await page.getByRole("option", { name: language, exact: true }).click();
}

test("the web interface switches to English and keeps the language after a reload", async ({
  page,
}) => {
  await page.goto(getClientListPath());
  await expect(page.getByRole("menuitem", { name: "Kunden" })).toBeVisible();

  await chooseLanguage(page, "English");
  await expect(page.getByRole("menuitem", { name: "Clients" })).toBeVisible();
  await expect(page.getByTestId("client-create-button")).toHaveText("Create client");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.reload();
  await expect(page.getByRole("menuitem", { name: "Clients" })).toBeVisible();

  await chooseLanguage(page, "Deutsch");
  await expect(page.getByRole("menuitem", { name: "Kunden" })).toBeVisible();
});

test("documents stay German in the English web interface", async ({ page }) => {
  const title = uniqueTitle("Language Test");
  await createOrder(page, title);
  await openOrder(page, title);
  await createInvoice(page);
  await issueDocument(page);

  await chooseLanguage(page, "English");
  await page.goto(getDocumentListPath());
  await page.getByPlaceholder("Search").fill(title);
  const card = page.locator(".p-card").filter({ hasText: title });
  await expect(card).toContainText("Invoice -");
  await card.getByRole("button", { name: "View" }).click();

  await expect(page.getByRole("button", { name: "Save e-invoice" })).toBeVisible();
  // the preview shows the document as its PDF does
  await expect(page.getByText("Rechnungsnummer:")).toBeVisible();
  await expect(page.getByText("Mit freundlichen Grüßen")).toBeVisible();

  // the defaults of the email are sent to the client, so they stay German as well
  await page.getByRole("button", { name: "Send by email" }).click();
  await expect(page.getByRole("dialog")).toContainText("Subject:");
  await expect(page.getByRole("dialog").locator("textarea")).toHaveValue(
    /^Sehr geehrte Damen und Herren,/,
  );
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

  await chooseLanguage(page, "Deutsch");
  await deleteDocument(page, title, /Rechnung -/);
  await deleteSubOrder(page, title, "Rechnung");
  await deleteOrder(page, title);
});
