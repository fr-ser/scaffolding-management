import { expect, test } from "@playwright/test";

import { getOrderListPath } from "../../frontend/src/helpers/routes";

test("reloads the login page when the user returns to the browser", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, httpCredentials: undefined });
  const response = await context.request.get(getOrderListPath(), {
    headers: { "Sec-Fetch-Mode": "navigate" },
  });
  expect(response.status()).toBe(401);
  const body = await response.text();

  // Headless Chromium cannot show the login prompt and may fail a navigation answered with a 401,
  // so the page is served with a 200.
  const page = await context.newPage();
  let loads = 0;
  await page.route(`**${getOrderListPath()}`, async (route) => {
    loads++;
    await route.fulfill({ status: 200, contentType: "text/html", body });
  });

  /** Headless pages are always visible, so the change is simulated. */
  const changeVisibility = (state: DocumentVisibilityState) =>
    page.evaluate((visibilityState) => {
      Object.defineProperty(document, "visibilityState", {
        value: visibilityState,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);

  await page.goto(getOrderListPath());
  await expect(page.getByText("Bitte melden Sie sich an")).toBeVisible();

  await changeVisibility("hidden");
  // a reload would have started before this second evaluation
  await page.evaluate(() => undefined);
  expect(loads).toBe(1);

  const reloaded = page.waitForEvent("load");
  await changeVisibility("visible");
  await reloaded;
  expect(loads).toBe(2);

  await page.getByRole("button", { name: "Neu laden" }).click();
  await expect.poll(() => loads).toBe(3);

  await context.close();
});
