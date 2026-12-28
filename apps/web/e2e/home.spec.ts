import { expect, test, type Page } from "@playwright/test";
import { mockReadState } from "./read-state-mock";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";

type MessengerMock = {
  delays: Map<string, number>;
  priyaId: string;
  priyaPreview: string;
  priyaAt: string;
  sendDelayMs: number;
};

async function mockSignedIn(page: Page): Promise<MessengerMock> {
  const mock: MessengerMock = {
    delays: new Map(),
    priyaId: "priya-1",
    priyaPreview: "Can you send the picnic photos?",
    priyaAt: "2026-12-26T09:12:00.000Z",
    sendDelayMs: 0,
  };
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
          {
            id: "contact:did:plc:chichou1",
            kind: "contact",
            name: "testchichou1",
            did: "did:plc:chichou1",
          },
          {
            id: "contact:did:plc:chichou2",
            kind: "contact",
            name: "testchichou2",
            did: "did:plc:chichou2",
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
        contactRequests: [],
        canCreateGroup: false,
        inviteCodeRequired: true,
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/notifications", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        invites: [
          {
            groupDid: "did:plc:invitegroup",
            handle: "cousins.family-social-group-host.fly.dev",
            name: "Cousins",
            message: "FamilySocial group invite",
            createdAt: "2026-12-26T10:00:00.000Z",
          },
        ],
        contactRequests: [],
        notices: [
          {
            id: "invite:did:plc:invitegroup",
            kind: "invite",
            title: "Cousins",
            preview: "FamilySocial group invite",
            createdAt: "2026-12-26T10:00:00.000Z",
          },
        ],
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
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/live")) {
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: "event: ready\ndata: {\"ok\":true}\n\n",
      });
      return;
    }
    if (url.pathname.endsWith("/inbox")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: inboxItems(mock), blockers: [] }),
      });
      return;
    }
    if (route.request().method() !== "GET") {
      if (mock.sendDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, mock.sendDelayMs));
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, uri: "at:space/sent" }),
      });
      return;
    }
    const chat = url.searchParams.get("chat");
    const delay = chat ? (mock.delays.get(chat) ?? 0) : 0;
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        messages: [
          {
            id: threadId(chat),
            chatId: chat,
            author: "Priya",
            authorDid: "did:plc:priya",
            text: threadText(chat),
            when: "09:12",
            mine: false,
          },
        ],
        blockers: [],
      }),
    });
  });
  await mockReadState(page, {
    notices: () => [
      {
        id: "invite:did:plc:invitegroup",
        kind: "invite",
        title: "Cousins",
        preview: "FamilySocial group invite",
        createdAt: "2026-12-26T10:00:00.000Z",
      },
    ],
    inbox: () => inboxItems(mock),
  });
  return mock;
}

function inboxItems(mock: MessengerMock) {
  return [
    {
      chatId: `group:${FAMILY_DID}`,
      conversationName: "The Family",
      messageId: "family-1",
      author: "Priya",
      preview: "Who is bringing dessert on Sunday?",
      createdAt: "2026-12-26T09:12:00.000Z",
      mine: false,
    },
    {
      chatId: "group:did:plc:cousins",
      conversationName: "Cousins",
      messageId: "cousins-1",
      author: "Priya",
      preview: "Cousins chat: movie night at mine?",
      createdAt: "2026-12-26T09:12:00.000Z",
      mine: false,
    },
    {
      chatId: "contact:did:plc:priya",
      conversationName: "Priya",
      messageId: mock.priyaId,
      author: "Priya",
      preview: mock.priyaPreview,
      createdAt: mock.priyaAt,
      mine: false,
    },
  ];
}

function threadText(chat: string | null) {
  if (chat === "contact:did:plc:priya") return "Can you send the picnic photos?";
  if (chat === "contact:did:plc:chichou1") return "hello from testchichou1";
  if (chat === "contact:did:plc:chichou2") return "hello from testchichou2";
  if (chat === "group:did:plc:cousins") return "Cousins chat: movie night at mine?";
  return "Who is bringing dessert on Sunday?";
}

function threadId(chat: string | null) {
  if (chat === "contact:did:plc:priya") return "priya-1";
  if (chat === "contact:did:plc:chichou1") return "chichou1-1";
  if (chat === "contact:did:plc:chichou2") return "chichou2-1";
  if (chat === "group:did:plc:cousins") return "cousins-1";
  return "family-1";
}

function feedGroups(page: Page) {
  return page.getByRole("complementary", { name: "Menu and groups" });
}

function messenger(page: Page) {
  return page.getByRole("complementary", { name: "Messages" });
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
  await expect(page.getByRole("button", { name: "Create an account" })).toBeVisible();
  await expect(page.getByText(/family admin still has to invite/i)).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Menu and groups" })).toHaveCount(0);
});

test("desktop shows three panels and a messages list", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(page.getByText("@alex", { exact: true })).toBeVisible();
  await expect(page.getByText("@alex.bsky.social")).toHaveCount(0);
  await expect(feedGroups(page).getByRole("button", { name: /Home/ })).toBeVisible();
  await expect(feedGroups(page).getByRole("button", { name: /The Family/ })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByText("Home feed moment")).toBeVisible();
  await expect(page.getByTestId("chat-list")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ })).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Priya/ })).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /testchichou1/ })).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /testchichou2/ })).toBeVisible();
});

test("switching Moments groups updates only the feed", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();

  await feedGroups(page).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
});

test("messages chats change independently of the feed", async ({ page }) => {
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
    page.getByTestId("moments-feed").getByText("@alex", { exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await feedGroups(page).getByRole("button", { name: /Home/ }).click();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByText("Home feed moment")).toBeVisible();
});

test("messages composer sends through the family API", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.sendDelayMs = 800;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await page.getByLabel("Message The Family").fill("See you at lunch.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("See you at lunch.")).toBeVisible();
  await expect(page.getByTestId("send-status")).toHaveText(/Sending/);
  await expect(page.getByTestId("send-status")).toHaveText(/Sent/);
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
});

test("switching conversations clears the previous feed immediately", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.delays.set("group:did:plc:cousins", 1500);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
  await backToChats(page);
  await messenger(page).getByTestId("chat-list").getByRole("button", { name: /Cousins/ }).click();
  await expect(page.getByTestId("message-list")).toBeVisible();
  await expect(messenger(page).getByRole("heading", { name: "Cousins" })).toBeVisible();
  await expect(page.getByTestId("message-loading")).toBeVisible();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toHaveCount(0);
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await expect(page.getByTestId("message-loading")).toHaveCount(0);
});

test("switching contact chats never keeps the previous thread on screen", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.delays.set("contact:did:plc:chichou2", 1500);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /testchichou1/);
  await expect(page.getByText("hello from testchichou1")).toBeVisible();
  await backToChats(page);
  await expect(page.getByText("hello from testchichou1")).toHaveCount(0);
  await messenger(page).getByTestId("chat-list").getByRole("button", { name: /testchichou2/ }).click();
  await expect(messenger(page).getByRole("heading", { name: "testchichou2" })).toBeVisible();
  await expect(page.getByTestId("message-list")).toHaveAttribute(
    "data-chat-id",
    "contact:did:plc:chichou2",
  );
  await expect(page.getByTestId("message-loading")).toBeVisible();
  await expect(page.getByText("hello from testchichou1")).toHaveCount(0);
  await expect(page.getByText("hello from testchichou2")).toBeVisible();
});

test("reopening a cached conversation shows its messages immediately", async ({ page }) => {
  const mock = await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /The Family/);
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
  await backToChats(page);
  await openChat(page, /Cousins/);
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await backToChats(page);
  mock.delays.set(`group:${FAMILY_DID}`, 1500);
  await messenger(page).getByTestId("chat-list").getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Who is bringing dessert on Sunday?")).toBeVisible();
  await expect(page.getByText("Cousins chat: movie night at mine?")).toHaveCount(0);
  await expect(page.getByTestId("message-loading")).toHaveCount(0);
});

test("a new message in another chat shows a toast and unread count", async ({ page }) => {
  const mock = await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await openChat(page, /Cousins/);
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  mock.priyaId = "priya-2";
  mock.priyaPreview = "The picnic photos are ready.";
  mock.priyaAt = new Date().toISOString();
  await expect(page.getByTestId("message-toast")).toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId("message-toast")).toContainText("The picnic photos are ready.");
  await backToChats(page);
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveText("1");
  await openChat(page, /Priya/);
  await backToChats(page);
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveCount(0);
});

test("phone switching conversations hides the previous feed immediately", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.delays.set("contact:did:plc:priya", 1500);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ }).click();
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  await page.getByRole("button", { name: "Back to chats" }).click();
  await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
  await expect(page.getByRole("complementary", { name: "Messages" }).getByRole("heading", { name: "Priya" })).toBeVisible();
  await expect(page.getByTestId("message-loading")).toBeVisible();
  await expect(page.getByText("Cousins chat: movie night at mine?")).toHaveCount(0);
  await expect(page.getByText("Can you send the picnic photos?")).toBeVisible();
});

test("phone send shows the message immediately with sending then sent", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.sendDelayMs = 800;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByTestId("chat-list").getByRole("button", { name: /The Family/ }).click();
  await page.getByLabel("Message The Family").fill("See you at lunch.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("See you at lunch.")).toBeVisible();
  await expect(page.getByTestId("send-status")).toHaveText(/Sending/);
  await expect(page.getByTestId("send-status")).toHaveText(/Sent/);
});

test("phone toast and unread count appear for a message in another chat", async ({ page }) => {
  const mock = await mockSignedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByTestId("chat-list").getByRole("button", { name: /Cousins/ }).click();
  await expect(page.getByText("Cousins chat: movie night at mine?")).toBeVisible();
  mock.priyaId = "priya-2";
  mock.priyaPreview = "The picnic photos are ready.";
  mock.priyaAt = new Date().toISOString();
  await expect(page.getByTestId("message-toast")).toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId("message-toast")).toContainText("The picnic photos are ready.");
  await page.getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveText("1");
});

test("phone layout uses bottom tabs and a list-to-thread messages pane", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.getByRole("navigation", { name: "Phone sections" })).toBeVisible();
  await expect(page.getByTestId("moments-feed")).toBeVisible();
  await expect(page.getByTestId("message-list")).toBeHidden();

  await page.getByRole("button", { name: "Groups" }).click();
  await expect(feedGroups(page).getByRole("button", { name: /The Family/ })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("main").getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Groups" }).click();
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

test("portrait tablet messages opens a chat over the list", async ({ page }) => {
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
