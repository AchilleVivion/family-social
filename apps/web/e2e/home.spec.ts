import { expect, test } from "@playwright/test";

test("desktop shows three panels and placeholder family UI", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(page.getByRole("button", { name: /The Family/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Mom's side/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Dad's side/ })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeVisible();
});

test("switching groups updates the feed and messenger", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByRole("button", { name: /Mom's side/ }).click();
  await expect(page.getByText("Mom's side picnic")).toBeVisible();
  await expect(page.getByText("Picnic Saturday if the weather holds.")).toBeVisible();

  await page.getByRole("button", { name: /Dad's side/ }).click();
  await expect(page.getByText("Workshop Saturday")).toBeVisible();
  await expect(page.getByText("Workshop is open after lunch.")).toBeVisible();
});

test("menu items open placeholder profile and settings", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.getByRole("button", { name: "Moments" }).click();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByText("Sunday roast is on")).toBeVisible();
});

test("messenger composer adds a local placeholder message", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByLabel("Message The Family").fill("See you at lunch.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("See you at lunch.")).toBeVisible();
});

test("phone layout uses bottom tabs for the three areas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.getByRole("navigation", { name: "Phone sections" })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();

  await page.getByRole("button", { name: "Groups" }).click();
  await expect(page.getByRole("button", { name: /The Family/ })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: /Dad's side/ }).click();
  await expect(page.getByText("Workshop Saturday")).toBeVisible();

  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByText("Workshop is open after lunch.")).toBeVisible();
});
