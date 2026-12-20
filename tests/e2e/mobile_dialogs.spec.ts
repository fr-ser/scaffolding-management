import { type Locator, type Page, expect, test } from "@playwright/test";

import { createOrder, deleteOrder, openOrder, uniqueTitle } from "./helpers";

/** A long file name without a space to break the line at, like that of a scan or an export. */
const LONG_FILE_NAME = "Aufmass_Geruest_Nordseite_Baustelle_Musterstrasse_2026-12-01.pdf";

/** Checks that the dialog fits the screen and that no button sticks out of it or has a cut label. */
async function expectDialogToFit(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  // the dialog grows to its size in an animation when it opens
  await expect
    .poll(() => dialog.evaluate((element) => element.getAnimations({ subtree: true }).length))
    .toBe(0);
  const viewportWidth = page.viewportSize()!.width;
  const dialogBox = (await dialog.boundingBox())!;
  expect(dialogBox.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(viewportWidth);

  const buttons = await dialog.getByRole("button").all();
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    const label = (await button.getAttribute("aria-label")) ?? (await button.innerText());
    const box = (await button.boundingBox())!;
    expect(box.x, label).toBeGreaterThanOrEqual(dialogBox.x);
    expect(box.x + box.width, label).toBeLessThanOrEqual(dialogBox.x + dialogBox.width);
    const { text, scrollWidth, clientWidth } = await button.evaluate((element) => ({
      text: element.textContent?.trim(),
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    // only a text label can be cut: the icon of PrimeVue's small icon-only buttons is always wider than their content box
    if (text) expect(scrollWidth, label).toBeLessThanOrEqual(clientWidth);
  }
}

for (const width of [360, 412]) {
  test.describe(`on a phone ${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });

    test("the attachment dialogs fit the screen", async ({ page }) => {
      const title = uniqueTitle("Mobile dialogs");
      await createOrder(page, title);
      // The attachments are stored in Dropbox, which the tests cannot reach.
      await page.route("**/api/orders/*/attachments", (route) =>
        route.fulfill({
          json: [
            { name: LONG_FILE_NAME, link: "https://example.test/long" },
            { name: "Foto.jpg", link: "https://example.test/short" },
          ],
        }),
      );
      await openOrder(page, title);

      await page.getByRole("button", { name: "Anlagen anzeigen" }).click();
      const dialog = page.getByRole("dialog", { name: "Anlagen" });
      await expect(dialog.getByText(LONG_FILE_NAME)).toBeVisible();
      await expectDialogToFit(page, dialog);

      await dialog.getByRole("button", { name: "Löschen" }).first().click();
      const confirmation = page.getByRole("alertdialog");
      await expect(confirmation.getByText(LONG_FILE_NAME)).toBeVisible();
      await expectDialogToFit(page, confirmation);
      await confirmation.getByRole("button", { name: "Abbrechen" }).click();

      await deleteOrder(page, title);
    });
  });
}
