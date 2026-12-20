import { expect, test } from "@playwright/test";

import { getOrderListPath } from "../../frontend/src/helpers/routes";
import { createOrder, deleteOrder, uniqueTitle } from "./helpers";

for (const width of [360, 412]) {
  test.describe(`on a phone ${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });

    test("the buttons of the order list line up", async ({ page }) => {
      // a title as long as a construction site address, next to the short titles of other orders
      const title = uniqueTitle("Schlesienstrasse 1, 63906 Erlenbach am Main");
      await createOrder(page, title);
      await page.goto(getOrderListPath());

      const editButtons = page.getByTestId("order-card").getByRole("button", { name: /Anschauen/ });
      await expect(editButtons.nth(1)).toBeVisible();
      const boxes = await Promise.all(
        (await editButtons.all()).slice(0, 5).map(async (button) => (await button.boundingBox())!),
      );
      const deleteButtonHeight = (await page
        .getByTestId("order-delete-button")
        .first()
        .boundingBox())!.height;
      for (const box of boxes) {
        expect(box.x).toBeCloseTo(boxes[0].x, 0);
        // the label stays on one line
        expect(box.height).toBeCloseTo(deleteButtonHeight, 0);
      }

      await deleteOrder(page, title);
    });
  });
}
