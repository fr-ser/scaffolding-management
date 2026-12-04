import { expect, test } from "@playwright/test";

import { getDocumentListPath, getOrderListPath } from "../../frontend/src/helpers/routes";

test("view a document from the document list", async ({ page }) => {
  await page.goto(getOrderListPath());

  const timestamp = String(Date.now());

  // Create an order to work with
  await page.getByTestId("order-create-button").click();
  await page.getByLabel("Bauvorhaben").fill("Document List Test " + timestamp);
  await page.getByTestId("order-client-select").locator("input").fill("Company 1");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.getByRole("option").first().click();
  await page.getByTestId("order-save-button").click();
  await page.waitForURL("**/orders");

  // Navigate to the created order
  await page.getByTestId("order-search-input").fill(timestamp);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByLabel("Anschauen / Bearbeiten").click();
  await page.waitForURL("**/orders/**/edit");

  // Create an invoice and generate a document
  await page.getByRole("button", { name: "Rechnung erstellen" }).click();
  await page.getByRole("tab", { name: "Neue Rechnung" }).click();
  await page.getByRole("button", { name: "Artikel" }).click();
  await page.getByLabel("Titel").fill("Scaffolding work");
  await page.getByLabel("Bezeichnung").fill("Scaffolding work description");
  const amountSection = page.locator('[data-name="amount"]');
  await amountSection.locator("input").nth(0).pressSequentially("10");
  await amountSection.getByTestId("unit-select").click();
  await page.getByRole("option", { name: "m²", exact: true }).click();
  await amountSection.locator("#price").pressSequentially("50");
  await page.getByRole("button", { name: "Leistungsdatum" }).click();
  await page.locator("#service-date-1 input").click();
  await page.locator('[data-p-today="true"]').click();
  await page.getByRole("button", { name: "Rechnung speichern" }).click();
  await expect(page.getByText("Eine neue Rechnung wurde erstellt.")).toBeVisible();
  await page.getByRole("button", { name: "Dokument Erstellen" }).click();
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
  await expect(page.getByText("Ein Dokumente wurde erstellt:").last()).toBeVisible();

  // Navigate to document list and search for the document
  await page.goto(getDocumentListPath());
  await page.getByPlaceholder("Suche").fill("Document List Test " + timestamp);
  await expect(page.getByText(/Rechnung -/)).toHaveCount(1);

  // Use the "Anschauen" button to navigate to the document view
  await page
    .getByText(/Rechnung -/)
    .locator("../..")
    .getByRole("button", { name: "Anschauen" })
    .click();
  await page.waitForURL("**/documents/**");
  await expect(page.getByText("Rechnung", { exact: true })).toBeVisible();

  // Return to document list and delete the document
  await page.goto(getDocumentListPath());
  await page.getByPlaceholder("Suche").fill("Document List Test " + timestamp);
  await expect(page.getByText(/Rechnung -/)).toHaveCount(1);
  await page
    .getByText(/Rechnung -/)
    .locator("../..")
    .getByRole("button", { name: "Löschen" })
    .click();
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
  await expect(page.getByText("Das Dokument wurde gelöscht")).toBeVisible();

  // Clean up: delete the invoice
  await page.goto(getOrderListPath());
  await page.getByTestId("order-search-input").fill(timestamp);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").getByLabel("Anschauen / Bearbeiten").click();
  await page.getByRole("tab", { name: /Rechnung/ }).click();
  await page.getByRole("button", { name: "Rechnung löschen" }).click();
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
  await expect(page.getByText("Die Rechnung wurde gelöscht.")).toBeVisible();

  // Clean up: delete the order
  await page.getByTestId("order-return-button").click();
  await page.getByTestId("order-search-input").fill(timestamp);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await page.getByTestId("order-card").first().getByTestId("order-delete-button").click();
  await page.getByRole("alertdialog").getByText("Bestätigen").click();
  await expect(page.getByText("Der Auftrag wurde gelöscht")).toBeVisible();
});
