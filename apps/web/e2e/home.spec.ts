import { expect, test } from "@playwright/test";

test("home page shows FamilySocial brand", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(page.getByText(/Moments feed and messenger/i)).toBeVisible();
});
