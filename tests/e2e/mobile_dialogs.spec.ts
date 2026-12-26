import { expect, test } from "@playwright/test";

import { createOrder, deleteOrder, expectDialogToFit, openOrder, uniqueTitle } from "./helpers";

/** A long file name without a space to break the line at, like that of a scan or an export. */
const LONG_FILE_NAME = "Aufmass_Geruest_Nordseite_Baustelle_Musterstrasse_2026-12-01.pdf";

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
