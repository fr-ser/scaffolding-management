import { expect, test } from "@playwright/test";

import {
  getClientListPath,
  getDocumentListPath,
  getOrderListPath,
} from "../../frontend/src/helpers/routes";
import { createOrder, deleteOrder, uniqueTitle } from "./helpers";

test("the order list keeps its search when an order is opened and closed", async ({ page }) => {
  const title = uniqueTitle("List State Test");
  await createOrder(page, title);

  await page.goto(getOrderListPath());
  const search = page.getByTestId("order-search-input");
  await search.fill(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);
  await expect(page).toHaveURL(/search=/);

  // with the button of the page
  await page.getByTestId("order-card").getByRole("link").click();
  await page.waitForURL("**/orders/**/edit");
  await page.getByTestId("order-return-button").click();
  await expect(search).toHaveValue(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);

  // with the back button of the browser
  await page.getByTestId("order-card").getByRole("link").click();
  await page.waitForURL("**/orders/**/edit");
  await page.goBack();
  await expect(search).toHaveValue(title);
  await expect(page.getByTestId("order-card")).toHaveCount(1);

  await deleteOrder(page, title);
});

test("a list keeps the entries loaded with the button, and the navigation starts it anew", async ({
  page,
}) => {
  await page.goto(getDocumentListPath());
  const cards = page.locator(".p-card");
  await expect(cards).toHaveCount(20);
  await page.getByRole("button", { name: "Weitere Dokumente laden" }).click();
  await expect(page).toHaveURL(/take=40/);
  // not the exact number, as the tests that run at the same time issue documents too
  await expect(cards.nth(20)).toBeVisible();

  await cards.last().getByRole("link").click();
  await page.waitForURL("**/documents/**/**");
  await page
    .getByRole("link")
    .filter({ has: page.locator(".pi-arrow-left") })
    .click();
  await expect(cards.nth(20)).toBeVisible();

  await page.getByRole("menuitem", { name: "Dokumente" }).click();
  await expect(cards).toHaveCount(20);
  await expect(page).toHaveURL(new RegExp(`${getDocumentListPath()}$`));
});

test("the client list keeps its search when a client is opened and closed", async ({ page }) => {
  await page.goto(getClientListPath());
  const search = page.getByTestId("client-search-input");
  await search.fill("a");
  await expect(page).toHaveURL(/search=a$/);

  await page.getByTestId("client-card").first().getByRole("link").click();
  await page.waitForURL("**/clients/**/edit");
  await page.locator("button:has(.pi-arrow-left)").first().click();
  await expect(search).toHaveValue("a");
});
