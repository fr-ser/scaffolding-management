import { type Page, expect, test } from "@playwright/test";

import { DocumentKind } from "../../backend/src/global/types/appTypes";
import {
  getClientCreatePath,
  getClientListPath,
  getOrderCreatePath,
  getOrderEditPath,
} from "../../frontend/src/helpers/routes";
import {
  createOrder,
  deleteOrder,
  deleteSubOrder,
  expectDialogToFit,
  openOrder,
  uniqueTitle,
} from "./helpers";

const getBanner = (page: Page) => page.getByTestId("draft-banner").filter({ visible: true });

async function openNewClient(page: Page) {
  await page.goto(getClientListPath());
  await page.getByTestId("client-create-button").click();
  await expect(page.getByLabel("Nachname")).toBeVisible();
}

test("continues a new client after the back button", async ({ page }) => {
  const name = uniqueTitle("Draft client");
  await openNewClient(page);
  await expect(getBanner(page)).toHaveCount(0);
  await page.getByLabel("Nachname").fill(name);
  await page.getByLabel("Stadt").fill("Draft city");
  await page.locator("#birthday input").pressSequentially("01/05/1990");
  await page.keyboard.press("Tab");
  await page.goBack();
  await expect(page.getByTestId("client-create-button")).toBeVisible();
  await expect(getBanner(page)).toHaveCount(0);

  await page.getByTestId("client-create-button").click();
  await expect(getBanner(page)).toContainText(name);
  await expect(page.getByLabel("Nachname")).toHaveValue("");
  await getBanner(page).getByRole("button", { name: "Fortsetzen" }).click();
  await expect(page.getByLabel("Nachname")).toHaveValue(name);
  await expect(page.getByLabel("Stadt")).toHaveValue("Draft city");
  await expect(page.locator("#birthday input")).toHaveValue("01/05/1990");
  await page.getByLabel("Speichern").click();
  await expect(page.getByText("Ein neuer Kunde wurde erstellt")).toBeVisible();

  await page.getByTestId("client-create-button").click();
  await expect(page.getByLabel("Nachname")).toHaveValue("");
  await expect(getBanner(page)).toHaveCount(0);
});

test("a confirmed close leaves no draft", async ({ page }) => {
  await openNewClient(page);
  await page.getByLabel("Nachname").fill("Closed client");
  await page.getByTestId("return-button").click();
  await page.getByRole("button", { name: "Ohne Speichern schließen" }).click();
  await expect(page.getByTestId("client-create-button")).toBeVisible();

  await page.getByTestId("client-create-button").click();
  await expect(page.getByLabel("Nachname")).toHaveValue("");
  await expect(getBanner(page)).toHaveCount(0);
});

test("keeps the input when the login has expired while saving", async ({ page }) => {
  const title = uniqueTitle("Expired login");
  await createOrder(page, title);
  await openOrder(page, title);
  await page.getByRole("button", { name: "Angebot erstellen" }).click();
  // by ID, as the label also points to the description of the order
  const offerPanel = page.getByRole("tabpanel", { name: "Neues Angebot" });
  await offerPanel.locator("#description").fill("Offer of an expired login");

  // the answer after the user cancelled the login prompt, which headless Chromium cannot show
  await page.route("**/api/orders/offers/", (route) => route.fulfill({ status: 401, body: "" }));
  let requestCount = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/orders/offers/")) requestCount++;
  });
  await page.getByRole("button", { name: "Angebot speichern" }).click();
  await expect(page.getByText("Das Angebot konnte nicht gespeichert werden.")).toBeVisible();
  await expect(page.getByText("Ein neues Angebot wurde erstellt.")).toHaveCount(0);
  expect(requestCount).toBe(1);
  await page.unroute("**/api/orders/offers/");

  // The page load asks for the login and then shows the same form again.
  await page.reload();
  await expect(getBanner(page)).toContainText("Offer of an expired login");
  await getBanner(page).getByRole("button", { name: "Fortsetzen" }).click();
  await expect(offerPanel.locator("#description")).toHaveValue("Offer of an expired login");
  await page.getByRole("button", { name: "Angebot speichern" }).click();
  await expect(page.getByText("Ein neues Angebot wurde erstellt.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: /Angebot / })).toBeVisible();
  await expect(getBanner(page)).toHaveCount(0);

  await deleteSubOrder(page, title, "Angebot");
  await deleteOrder(page, title);
});

test("every entity has its own draft", async ({ page }) => {
  await page.goto(getClientCreatePath());
  await page.getByLabel("Nachname").fill("Draft of a client");
  await page.goto(getOrderCreatePath());
  await expect(page.getByLabel("Bauvorhaben")).toBeVisible();
  await expect(getBanner(page)).toHaveCount(0);
  await page.getByLabel("Bauvorhaben").fill("Draft of an order");

  const kinds = Object.values(DocumentKind);
  for (const kind of kinds) {
    await page.goto(getOrderEditPath("A2", kind, "new"));
    const description = page.locator("textarea#description").filter({ visible: true }).last();
    // the order has a description too
    await expect(page.getByRole("button", { name: `${kind} speichern` })).toBeVisible();
    await expect(getBanner(page)).toHaveCount(0);
    await description.fill(`Draft of ${kind}`);
  }

  await page.goto(getClientCreatePath());
  await expect(getBanner(page)).toContainText("Draft of a client");
  await page.goto(getOrderCreatePath());
  await expect(getBanner(page)).toContainText("Draft of an order");
  for (const kind of kinds) {
    await page.goto(getOrderEditPath("A2", kind, "new"));
    await expect(getBanner(page)).toContainText(`Draft of ${kind}`);
  }
  // the draft belongs to its order
  await page.goto(getOrderEditPath("A3", DocumentKind.offer, "new"));
  await expect(page.getByRole("button", { name: "Angebot speichern" })).toBeVisible();
  await expect(getBanner(page)).toHaveCount(0);
});

test.describe("on a phone 320px wide", () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

  test("the banner and the question fit the screen", async ({ page }) => {
    await openNewClient(page);
    await page.getByLabel("Nachname").fill("Gerüstbaugesellschaft".repeat(5));
    await page.goBack();
    await page.getByTestId("client-create-button").click();
    await expectDialogToFit(page, getBanner(page));

    await getBanner(page).getByRole("button", { name: "Fortsetzen" }).click();
    await page.getByTestId("return-button").click();
    await expectDialogToFit(page, page.getByRole("alertdialog"));
  });
});
