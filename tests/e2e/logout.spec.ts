import { type Page, type Request, type Response, expect, test } from "@playwright/test";

import { getClientListPath } from "../../frontend/src/helpers/routes";

/** Logs in like a browser after the user typed the credentials into its login prompt. */
async function logIn(page: Page, baseURL: string, username: string) {
  const url = new URL(getClientListPath(), baseURL);
  url.username = username;
  url.password = "local";
  await page.goto(url.href);
  await expect(page.getByTestId("logout-button")).toBeVisible();
}

/**
 * Runs the action and expects the server to ask the browser for a login on the page load it starts.
 * Headless Chromium cannot show the login prompt: depending on its version it shows the 401 page or fails the navigation.
 */
async function expectLoginPrompt(page: Page, action: () => Promise<unknown>) {
  let prompted = false;
  const onResponse = (response: Response) => {
    if (response.request().isNavigationRequest() && response.status() === 401) prompted = true;
  };
  const onRequestFailed = (request: Request) => {
    if (request.isNavigationRequest() && isLoginPromptError(request.failure()?.errorText)) {
      prompted = true;
    }
  };
  page.on("response", onResponse);
  page.on("requestfailed", onRequestFailed);
  try {
    await action().catch((error: unknown) => {
      if (!isLoginPromptError(String(error))) throw error;
    });
    await expect.poll(() => prompted, { message: "the browser is asked for a login" }).toBe(true);
  } finally {
    page.off("response", onResponse);
    page.off("requestfailed", onRequestFailed);
  }
}

function isLoginPromptError(errorText?: string) {
  return errorText?.includes("ERR_INVALID_AUTH_CREDENTIALS") ?? false;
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

  // the reload after the logout is rejected
  await expectLoginPrompt(page, () => page.getByTestId("logout-button").click());

  // The server rejects only the reload, so the browser has forgotten the login if it is asked again.
  // It would send the stored login otherwise, which the server accepts.
  await expectLoginPrompt(page, () => page.goto(getClientListPath()));

  // Another user can log in, e.g. the employee, who may not create clients.
  // In a new tab of the same browser, as the error page of a failed navigation can interrupt the next one.
  const nextPage = await context.newPage();
  await logIn(nextPage, baseURL!, "mitarbeiter");
  await expect(nextPage.getByTestId("client-create-button")).toHaveCount(0);
  await context.close();
});
