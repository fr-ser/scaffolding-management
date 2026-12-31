import { type Page, expect, test } from "@playwright/test";

import {
  getClientListPath,
  getOrderEditPath,
  getOrderListPath,
} from "../../frontend/src/helpers/routes";

// The frontend assumes all permissions until it has loaded those of the user,
// so every check for a missing control follows one that proves they were loaded.

/** Records API requests that failed, e.g. because the page loads data the user may not see. */
function trackFailedRequests(page: Page) {
  const failedRequests: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 400) {
      failedRequests.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
  return failedRequests;
}

test.describe("employee", () => {
  test.use({ httpCredentials: { username: "mitarbeiter", password: "local" } });

  test("can only look at orders and clients", async ({ page }) => {
    const failedRequests = trackFailedRequests(page);
    await page.goto(getOrderListPath());

    const navigation = page.locator(".p-menubar");
    await expect(navigation.getByText("Aufträge")).toBeVisible();
    await expect(navigation.getByText("Berichte")).toHaveCount(0);
    await expect(navigation.getByText("Dokumente")).toHaveCount(0);
    await expect(navigation.getByText("Artikel")).toHaveCount(0);

    const orderCard = page.getByTestId("order-card").first();
    await expect(orderCard.getByRole("button", { name: "Anschauen", exact: true })).toBeVisible();
    await expect(page.getByTestId("order-create-button")).toHaveCount(0);
    await expect(page.getByTestId("order-delete-button")).toHaveCount(0);

    await orderCard.getByRole("button", { name: "Anschauen", exact: true }).click();
    await page.waitForURL("**/orders/**/edit");
    await expect(page.getByLabel("Bauvorhaben")).not.toHaveValue("");
    await expect(page.getByTestId("order-save-button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Löschen" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Rechnung erstellen" })).toHaveCount(0);

    await page.goto(getClientListPath());
    // Opens a seeded client with a last name: the first card of the list can be a company
    // without one, e.g. a client created by another test or the later seeded ones.
    await page.getByTestId("client-search-input").fill("Last Name 1");
    await expect(page.getByTestId("client-card")).toHaveCount(1);
    const clientCard = page.getByTestId("client-card").first();
    await expect(clientCard.getByRole("button", { name: "Anschauen", exact: true })).toBeVisible();
    await expect(page.getByTestId("client-create-button")).toHaveCount(0);
    await expect(clientCard.getByRole("button", { name: "Löschen" })).toHaveCount(0);

    await clientCard.getByRole("button", { name: "Anschauen", exact: true }).click();
    await page.waitForURL("**/clients/**/edit");
    await expect(page.getByLabel("Nachname")).not.toHaveValue("");
    await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(0);

    expect(failedRequests).toEqual([]);
  });
});

test.describe("invoicing user", () => {
  test.use({ httpCredentials: { username: "rechnungsverwaltung", password: "local" } });

  test("can work on sub-orders but not create orders or edit clients", async ({ page }) => {
    const failedRequests = trackFailedRequests(page);
    await page.goto(getClientListPath());
    // Opens a seeded client with a last name: the first card of the list can be a company
    // without one, e.g. a client created by another test or the later seeded ones.
    await page.getByTestId("client-search-input").fill("Last Name 1");
    await expect(page.getByTestId("client-card")).toHaveCount(1);
    const clientCard = page.getByTestId("client-card").first();
    await expect(clientCard.getByRole("button", { name: "Anschauen", exact: true })).toBeVisible();
    await expect(page.getByTestId("client-create-button")).toHaveCount(0);

    await page.goto(getOrderListPath());
    const orderCard = page.getByTestId("order-card").first();
    await expect(orderCard.getByRole("button", { name: "Anschauen / Bearbeiten" })).toBeVisible();
    await expect(page.getByTestId("order-create-button")).toHaveCount(0);
    await expect(page.getByTestId("order-delete-button")).toHaveCount(0);

    await orderCard.getByRole("button", { name: "Anschauen / Bearbeiten" }).click();
    await page.waitForURL("**/orders/**/edit");
    await expect(page.getByTestId("order-save-button")).toBeVisible();
    await expect(page.getByRole("button", { name: "Rechnung erstellen" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Löschen", exact: true })).toHaveCount(0);
    expect(failedRequests).toEqual([]);
  });
});

test.describe("diagnostics login", () => {
  test.use({ httpCredentials: { username: "readonly", password: "local" } });

  test("can look at the sub-orders of an order but not change them", async ({ page }) => {
    const failedRequests = trackFailedRequests(page);
    await page.goto(getOrderEditPath("A1"));

    await page
      .getByRole("tab", { name: /Rechnung/ })
      .first()
      .click();
    await expect(page.getByLabel("Rechnungsdatum")).not.toHaveValue("");
    await expect(page.getByLabel("Rechnungsdatum")).toBeDisabled();
    for (const name of [/speichern/i, /löschen/i, /erstellen/i]) {
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }
    // this login may not store anything, not even the device it is used on
    expect(failedRequests).toEqual([expect.stringMatching(/^403 POST .*\/api\/users\/device$/)]);
  });
});
