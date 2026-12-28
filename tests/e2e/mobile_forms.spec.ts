import { type Locator, expect, test } from "@playwright/test";

import { DocumentKind } from "../../backend/src/global/types/appTypes";
import { getDocumentViewPath, getOrderEditPath } from "../../frontend/src/helpers/routes";

/** Checks that no field or button of the panel sticks out of its content box. */
async function expectFieldsWithinPanel(panel: Locator) {
  await expect(panel.locator("input").first()).toBeVisible();
  const outside = await panel.evaluate((element) => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const left = box.left + parseFloat(style.paddingLeft);
    const right = box.right - parseFloat(style.paddingRight);
    return [...element.querySelectorAll("input, textarea, button, .p-select")]
      .filter((field) => !field.closest(".p-hidden-accessible"))
      .map((field) => ({ field, box: field.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.left < left - 1 || box.right > right + 1))
      .map(({ field }) => field.id || field.textContent?.trim() || field.className);
  });
  expect(outside).toEqual([]);
}

// 320 is the first iPhone SE, 375 the later ones
for (const width of [320, 375]) {
  test.describe(`on a phone ${width}px wide`, () => {
    test.use({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true });

    test("the fields of the sub-orders fit the screen", async ({ page }) => {
      // the seeded order has every kind of sub-order, its invoice two service dates
      await page.goto(getOrderEditPath("A1"));
      for (const tabName of [/Angebote/, /Rechnungen/, /Gutschriften/, /Mahnungen/]) {
        await page.getByRole("tab", { name: tabName }).click();
        await expectFieldsWithinPanel(page.getByRole("tabpanel"));
      }

      await page.getByRole("tab", { name: /Rechnungen/ }).click();
      // the floating label of a service date stays clear of the date above it
      const firstDateBox = (await page.getByLabel("Leistungsdatum 1").boundingBox())!;
      const secondLabelBox = (await page.getByText("Leistungsdatum 2").boundingBox())!;
      expect(secondLabelBox.y).toBeGreaterThanOrEqual(firstDateBox.y + firstDateBox.height);

      // the buttons of a position stay in one row
      const position = page.getByRole("tabpanel").locator("p", { hasText: "Position 1" });
      const header = position.locator("..");
      const buttonBoxes = await Promise.all(
        (await header.getByRole("button").all()).map(
          async (button) => (await button.boundingBox())!,
        ),
      );
      expect(buttonBoxes).toHaveLength(2);
      expect(buttonBoxes[1].y).toBeCloseTo(buttonBoxes[0].y, 0);
    });

    test("the buttons of the document view keep their labels on one line", async ({ page }) => {
      await page.goto(getDocumentViewPath(DocumentKind.invoice, "R2020-01-1"));
      const buttons = page.getByRole("button", {
        name: /E-Rechnung speichern|PDF speichern|Auftrag anzeigen|E-Mail-Versand/,
      });
      await expect(buttons).toHaveCount(3);
      for (const button of await buttons.all()) {
        const label = await button.innerText();
        const lineCount = await button.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element.querySelector(".p-button-label")!);
          // one rectangle per line of the wrapped text
          return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
        });
        expect(lineCount, label).toBe(1);
        const box = (await button.boundingBox())!;
        expect(box.x + box.width, label).toBeLessThanOrEqual(width);
      }
    });
  });
}
