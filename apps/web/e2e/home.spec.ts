import { expect, test, type Page } from "@playwright/test";

function feedGroups(page: Page) {
  return page.getByRole("complementary", { name: "Menu and groups" });
}

test("desktop shows three panels and placeholder family UI", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /The Family/ })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /Mom's side/ })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /Dad's side/ })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ })).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Priya/ })).toBeVisible();
});

test("switching Famileo groups updates only the feed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await feedGroups(page).getByRole("button", { name: /Mom's side/ }).click();
  await expect(page.getByText("Mom's side picnic")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
  await expect(page.getByText("Picnic Saturday if the weather holds.")).toBeHidden();

  await feedGroups(page).getByRole("button", { name: /Dad's side/ }).click();
  await expect(page.getByText("Workshop Saturday")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
});

test("messenger chats change independently of the feed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ }).click();
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await expect(page.getByText("Sunday roast is on")).toBeVisible();

  await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
  await expect(page.getByText("Can you send the picnic photos?")).toBeVisible();
  await expect(page.getByText("Sunday roast is on")).toBeVisible();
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
  await expect(feedGroups(page).getByRole("button", { name: /The Family/ })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await feedGroups(page).getByRole("button", { name: /Dad's side/ }).click();
  await expect(page.getByText("Workshop Saturday")).toBeVisible();

  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await page.getByTestId("chat-list").getByRole("button", { name: /Weekend plans/ }).click();
  await expect(page.getByText("Anyone free Saturday morning?")).toBeVisible();
  await expect(page.getByText("Workshop Saturday")).toBeHidden();
});
