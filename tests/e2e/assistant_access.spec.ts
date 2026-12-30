import { type Page, expect, test } from "@playwright/test";
import { createHash } from "node:crypto";

import { getDebugPath } from "../../frontend/src/helpers/routes";

const CALLBACK = "http://localhost:3118/callback";
const VERIFIER = "a-code-verifier-of-at-least-43-characters-0123456789";

/** Registers an assistant and returns the address it opens for the user, found like an assistant does. */
async function getAuthorizationUrl(page: Page, name = "Test assistant") {
  const metadata = await page.request.get("/.well-known/oauth-authorization-server");
  const { authorization_endpoint, registration_endpoint } = await metadata.json();
  const registration = await page.request.post(new URL(registration_endpoint).pathname, {
    data: { client_name: name, redirect_uris: [CALLBACK] },
  });
  const { client_id: clientId } = (await registration.json()) as { client_id: string };
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    state: "a/b+c&d=e",
  });
  return { clientId, url: `${new URL(authorization_endpoint).pathname}?${params}` };
}

/** Whether the page is wider than the window, which makes a phone scroll sideways. */
function getOverflow(page: Page) {
  return page.evaluate(() =>
    Math.max(
      ...[document.documentElement, ...document.querySelectorAll(".overflow-auto")].map(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ),
  );
}

test.beforeEach(async ({ page }) => {
  // stands for the assistant
  await page.route(`${CALLBACK}?*`, (route) => route.fulfill({ body: "connected" }));
});

test("connects an assistant, which the system administrator can disconnect", async ({
  page,
  browser,
  baseURL,
}) => {
  // other tests connect assistants at the same time, so this one is found by its name
  const name = `Assistant ${Date.now()}`;
  const { url, clientId } = await getAuthorizationUrl(page, name);
  await page.goto(url);
  await expect(page.getByText(`„${name}“`)).toBeVisible();
  await expect(page.getByText("Verwendet Ihre Anmeldung: admin")).toBeVisible();
  await expect(page.getByText("Darf nichts ändern")).toBeVisible();
  await expect(page.getByLabel("Nur lesen")).toBeChecked();
  await page.getByLabel("Lesen und ändern").check();
  await expect(page.getByText("Darf nichts ändern")).toHaveCount(0);
  await page.getByRole("button", { name: "Erlauben" }).click();
  await expect(page).toHaveURL(/^http:\/\/localhost:3118\/callback\?code=/);
  const answer = new URL(page.url()).searchParams;
  expect(answer.get("state")).toBe("a/b+c&d=e");

  const tokens = await page.request.post("/api/oauth/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: CALLBACK,
      code: answer.get("code")!,
      code_verifier: VERIFIER,
    },
  });
  const { access_token, scope } = await tokens.json();
  expect(scope).toBe("read write");
  const requestStatus = async () => {
    // without the login of the config: the assistant only has its token
    const response = await fetch(`${baseURL}/api/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access_token}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    return response.status;
  };
  expect(await requestStatus()).toBe(200);

  const context = await browser.newContext({
    baseURL,
    httpCredentials: { username: "sysadmin", password: "local" },
  });
  const adminPage = await context.newPage();
  await adminPage.goto(getDebugPath());
  await adminPage.getByRole("tab", { name: "KI-Assistenten" }).click();
  const connection = adminPage.getByTestId("assistant-connection").filter({ hasText: name });
  await expect(connection).toContainText("Benutzer: admin");
  await expect(connection).toContainText("Zugriff: lesen und ändern");
  for (const width of [320, 375]) {
    await adminPage.setViewportSize({ width, height: 667 });
    await expect(connection.getByRole("button", { name: "Trennen" })).toBeVisible();
    expect(await getOverflow(adminPage)).toBeLessThanOrEqual(0);
  }

  await connection.getByRole("button", { name: "Trennen" }).click();
  await adminPage
    .getByRole("alertdialog")
    .getByRole("button", { name: "Trennen", exact: true })
    .click();
  await expect(connection).toHaveCount(0);
  expect(await requestStatus()).toBe(401);
  await context.close();
});

test("returns to the assistant without access when cancelled", async ({ page }) => {
  await page.goto((await getAuthorizationUrl(page)).url);
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page).toHaveURL(/callback\?error=access_denied/);
});

test("explains an invalid request", async ({ page }) => {
  await page.goto("/oauth/authorize?client_id=unknown");
  await expect(page.getByTestId("access-error")).toContainText("ungültig");
  await expect(page.getByRole("button", { name: "Erlauben" })).toHaveCount(0);
});

test.describe("employee", () => {
  test.use({ httpCredentials: { username: "mitarbeiter", password: "local" } });

  test("cannot connect an assistant", async ({ page }) => {
    await page.goto((await getAuthorizationUrl(page)).url);
    await expect(page.getByTestId("access-error")).toContainText("keine KI-Assistenten");
    await expect(page.getByRole("button", { name: "Erlauben" })).toHaveCount(0);
  });
});

for (const width of [320, 375]) {
  test(`fits a phone of ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 667 });
    await page.goto((await getAuthorizationUrl(page)).url);
    await expect(page.getByRole("button", { name: "Erlauben" })).toBeVisible();
    expect(await getOverflow(page)).toBeLessThanOrEqual(0);
    await page.getByLabel("Lesen und ändern").check();
    expect(await getOverflow(page)).toBeLessThanOrEqual(0);
  });
}
