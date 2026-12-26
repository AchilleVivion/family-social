import { expect, test, type Page } from "@playwright/test";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";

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
  await page.route("**/api/family", async (route) => {
    if (route.request().method() !== "GET") {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        groups: [
          {
            did: FAMILY_DID,
            handle: "the-family.family-social-group-host.fly.dev",
            name: "The Family",
            description: "Famileo group",
            memberCount: 2,
            kind: "famileo",
            momentsSpace: `at:space/${FAMILY_DID}/social.grain.group.pool/self`,
            messengerSpace: `at:space/${FAMILY_DID}/social.kinspaces.community/chat`,
          },
        ],
        conversations: [
          {
            id: `group:${FAMILY_DID}`,
            kind: "famileo-group",
            name: "The Family",
            groupDid: FAMILY_DID,
          },
          {
            id: "group:did:plc:cousins",
            kind: "messenger-group",
            name: "Cousins",
            groupDid: "did:plc:cousins",
          },
          {
            id: "contact:did:plc:priya",
            kind: "contact",
            name: "Priya",
            did: "did:plc:priya",
          },
        ],
        invites: [
          {
            groupDid: "did:plc:invitegroup",
            handle: "cousins.family-social-group-host.fly.dev",
            name: "Cousins",
            message: "FamilySocial group invite",
            createdAt: "2026-12-26T10:00:00.000Z",
          },
        ],
        canCreateGroup: false,
        inviteCodeRequired: true,
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/feed**", async (route) => {
    if (route.request().method() !== "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }
    const url = new URL(route.request().url());
    const group = url.searchParams.get("group");
    const moments =
      group && group !== "home"
        ? [
            {
              id: "m-family",
              groupDid: FAMILY_DID,
              groupName: "The Family",
              author: "testchichou1.bsky.social",
              authorDid: "did:plc:jp2dmvbgy725j7d5bxuz5ne2",
              caption: "Sunday roast is on.",
              when: "Today",
              photoUrl:
                "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
              photoLabel: "Sunday roast is on.",
              createdAt: "2026-12-25T12:00:00.000Z",
              comments: [
                {
                  id: "c-family",
                  author: "Priya",
                  authorDid: "did:plc:priya",
                  text: "Save me a plate.",
                  when: "Today",
                  createdAt: "2026-12-25T12:10:00.000Z",
                },
              ],
              reactions: [{ emoji: "❤️", count: 1, mine: false }],
              viewerReaction: null,
            },
          ]
        : [
            {
              id: "m-home",
              groupDid: FAMILY_DID,
              groupName: "The Family",
              author: "testchichou2.bsky.social",
              authorDid: "did:plc:dgfp2i4ayrgafibge76upjsu",
              caption: "Home feed moment",
              when: "Today",
              photoUrl: null,
              photoLabel: "Home feed moment",
              createdAt: "2026-12-25T13:00:00.000Z",
              comments: [],
              reactions: [],
              viewerReaction: null,
            },
          ];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ moments, blockers: [] }),
    });
  });
  await page.route("**/api/family/members**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        viewerCanInvite: true,
        members: [
          { did: "did:plc:testfamily", handle: "alex.bsky.social", isAdmin: true },
          { did: "did:plc:them", handle: "them.bsky.social", isAdmin: false },
        ],
      }),
    });
  });
  await page.route("**/api/family/invite", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/comment", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/reaction", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/messages**", async (route) => {
    if (route.request().method() !== "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }
    const chat = new URL(route.request().url()).searchParams.get("chat");
    const text =
      chat === "contact:did:plc:priya"
        ? "Can you send the picnic photos?"
        : chat === "group:did:plc:cousins"
          ? "Cousins chat: movie night at mine?"
          : "Who is bringing dessert on Sunday?";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        messages: [
          {
            id: "c1",
            chatId: chat,
            author: "Priya",
            authorDid: "did:plc:priya",
            text,
            when: "09:12",
            mine: false,
          },
        ],
        blockers: [],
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
  await expect(feedGroups(page).getByRole("button", { name: /Home/ })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /The Family/ })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByText("Home feed moment")).toBeVisible();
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

  await feedGroups(page).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
});

test("messenger chats change independently of the feed", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await feedGroups(page).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();

  await openChat(page, /Cousins/);
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();

  await backToChats(page);
  await openChat(page, /Priya/);
  await expect(page.getByText("Can you send the picnic photos?")).toBeVisible();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();
});

test("menu items open profile and settings", async ({ page }) => {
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

  await page.getByRole("button", { name: "Moments", exact: true }).click();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByText("Home feed moment")).toBeVisible();
});

test("messenger composer sends through the family API", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await page.getByLabel("Message The Family").fill("See you at lunch.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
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
  await feedGroups(page).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();

  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();
  await page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ }).click();
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await expect(page.getByText("Sunday roast is on.")).toBeHidden();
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

  await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
  await expect(page.getByText("Can you send the picnic photos?")).toBeVisible();
  await expect(page.getByTestId("chat-list")).toBeHidden();
  const tabletTabs = page.getByRole("navigation", { name: "Phone sections" });
  expect((await tabletTabs.boundingBox())?.height ?? 0).toBeLessThan(120);
  expect((await page.getByTestId("message-list").boundingBox())?.height ?? 0).toBeGreaterThan(240);

  await page.getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
});
