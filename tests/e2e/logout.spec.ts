import { type Page, expect, test } from "@playwright/test";

import { getClientListPath } from "../../frontend/src/helpers/routes";

/** Logs in like a browser after the user typed the credentials into its login prompt. */
async function logIn(page: Page, baseURL: string, username: string) {
  const url = new URL(getClientListPath(), baseURL);
  url.username = username;
  url.password = "local";
  await page.goto(url.href);
  await expect(page.getByTestId("logout-button")).toBeVisible();
}

test("logs out, so the browser asks for a login again", async ({ browser, baseURL }) => {
  // Without the credentials of the config, which Playwright would send at every login prompt,
  // so that the browser itself stores the login.
  const context = await browser.newContext({ baseURL, httpCredentials: undefined });
  const page = await context.newPage();

  await logIn(page, baseURL!, "admin");
  // the browser sends the stored login without being asked
  await page.goto(getClientListPath());
  await expect(page.getByTestId("client-create-button")).toBeVisible();

  // Headless Chromium cannot show the login prompt and fails the navigation instead
  const isLoginPrompt = (errorText?: string) => errorText === "net::ERR_INVALID_AUTH_CREDENTIALS";
  const rejectedReload = page.waitForEvent(
    "requestfailed",
    (request) =>
      new URL(request.url()).pathname === "/" && isLoginPrompt(request.failure()?.errorText),
  );
  await page.getByTestId("logout-button").click();
  await rejectedReload;

  // the server rejects only the reload, so the browser has forgotten the login if it is asked again
  await expect(page.goto(getClientListPath())).rejects.toThrow("ERR_INVALID_AUTH_CREDENTIALS");

  // Another user can log in, e.g. the employee, who may not create clients.
  // In a new tab of the same browser, as the error page of the failed navigation would interrupt the next one.
  const nextPage = await context.newPage();
  await logIn(nextPage, baseURL!, "mitarbeiter");
  await expect(nextPage.getByTestId("client-create-button")).toHaveCount(0);
  await context.close();
});
