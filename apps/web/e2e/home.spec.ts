import { expect, test, type Page } from "@playwright/test";

async function mockSignedIn(page: Page) {
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        signedIn: true,
        did: "did:plc:testfamily",
        handle: "alex.bsky.social",
      }),
    });
  });
}

function feedGroups(page: Page) {
  return page.getByRole("complementary", { name: "Menu and groups" });
}

function messenger(page: Page) {
  return page.getByRole("complementary", { name: "Messenger" });
}

async function openChat(page: Page, name: RegExp) {
  await messenger(page).getByTestId("chat-list").getByRole("button", { name }).click();
  await expect(page.getByTestId("message-list")).toBeVisible();
  await expect(page.getByTestId("chat-list")).toBeHidden();
}

async function backToChats(page: Page) {
  await messenger(page).getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();
}

test("signed-out visitors see the Atmosphere login screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(page.getByLabel("Handle")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Atmosphere" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Menu and groups" })).toHaveCount(0);
});

test("desktop shows three panels and a messenger list", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(page.getByText("@alex.bsky.social")).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /The Family/ })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /Mom's side/ })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /Dad's side/ })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ })).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Priya/ })).toBeVisible();
});

test("switching Famileo groups updates only the feed", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();

  await feedGroups(page).getByRole("button", { name: /Mom's side/ }).click();
  await expect(page.getByText("Mom's side picnic")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
  await expect(page.getByText("Picnic Saturday if the weather holds.")).toBeHidden();

  await feedGroups(page).getByRole("button", { name: /Dad's side/ }).click();
  await expect(page.getByText("Workshop Saturday")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
});

test("messenger chats change independently of the feed", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await feedGroups(page).getByRole("button", { name: /Mom's side/ }).click();
  await expect(page.getByText("Mom's side picnic")).toBeVisible();

  await openChat(page, /Cousins/);
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await expect(page.getByText("Mom's side picnic")).toBeVisible();
  await expect(page.getByText("Sunday roast is on")).toBeHidden();

  await backToChats(page);
  await openChat(page, /Priya/);
  await expect(page.getByText("Can you send the picnic photos?")).toBeVisible();
  await expect(page.getByText("Mom's side picnic")).toBeVisible();
  await expect(page.getByText("Sunday roast is on")).toBeHidden();
});

test("menu items open placeholder profile and settings", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await expect(
    page.getByTestId("moments-feed").getByText("@alex.bsky.social"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.getByRole("button", { name: "Moments" }).click();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByText("Sunday roast is on")).toBeVisible();
});

test("messenger composer adds a local placeholder message", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await page.getByLabel("Message The Family").fill("See you at lunch.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("See you at lunch.")).toBeVisible();
});

test("phone layout uses bottom tabs and a list-to-thread messenger", async ({ page }) => {
  await mockSignedIn(page);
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
  await expect(page.getByTestId("message-list")).toBeHidden();
  await page.getByTestId("chat-list").getByRole("button", { name: /Weekend plans/ }).click();
  await expect(page.getByText("Anyone free Saturday morning?")).toBeVisible();
  await expect(page.getByText("Workshop Saturday")).toBeHidden();
  await expect(page.getByRole("button", { name: "Back to chats" })).toBeVisible();
  const phoneTabs = page.getByRole("navigation", { name: "Phone sections" });
  await expect(phoneTabs).toBeVisible();
  expect((await phoneTabs.boundingBox())?.height ?? 0).toBeLessThan(120);
  expect((await page.getByTestId("message-list").boundingBox())?.height ?? 0).toBeGreaterThan(240);

  await page.getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
});

test("portrait tablet messenger opens a chat over the list", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");

  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();

  await page.getByTestId("chat-list").getByRole("button", { name: /Grandma June/ }).click();
  await expect(page.getByText("Did you get the jam jars?")).toBeVisible();
  await expect(page.getByTestId("chat-list")).toBeHidden();
  const tabletTabs = page.getByRole("navigation", { name: "Phone sections" });
  expect((await tabletTabs.boundingBox())?.height ?? 0).toBeLessThan(120);
  expect((await page.getByTestId("message-list").boundingBox())?.height ?? 0).toBeGreaterThan(240);

  await page.getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
});
