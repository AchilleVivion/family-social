import { expect, test, type Page } from "@playwright/test";
import { mockReadState, type ReadStateMock } from "./read-state-mock";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";

type BadgeMock = {
  priyaId: string;
  priyaPreview: string;
  priyaAt: string;
  familyId: string;
  familyPreview: string;
  familyAt: string;
  notices: Array<{
    id: string;
    kind: "invite" | "contact-request" | "contact-accepted" | "moment";
    title: string;
    preview: string;
    createdAt: string;
  }>;
};

function later() {
  return new Date().toISOString();
}

async function mockSignedIn(page: Page): Promise<{ badges: BadgeMock; read: ReadStateMock }> {
  const badges: BadgeMock = {
    priyaId: "priya-1",
    priyaPreview: "Can you send the picnic photos?",
    priyaAt: "2026-12-26T09:12:00.000Z",
    familyId: "family-1",
    familyPreview: "Who is bringing dessert on Sunday?",
    familyAt: "2026-12-26T09:12:00.000Z",
    notices: [
      {
        id: "invite:did:plc:invitegroup",
        kind: "invite",
        title: "Cousins",
        preview: "FamilySocial group invite",
        createdAt: "2026-12-26T10:00:00.000Z",
      },
    ],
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
            id: "contact:did:plc:priya",
            kind: "contact",
            name: "Priya",
            did: "did:plc:priya",
          },
        ],
        invites: [],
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
        invites: [],
        contactRequests: [],
        notices: badges.notices,
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/feed**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ moments: [], blockers: [] }),
    });
  });
  await page.route("**/api/family/messages**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/live")) {
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: 'event: ready\ndata: {"ok":true}\n\n',
      });
      return;
    }
    if (url.pathname.endsWith("/inbox")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              chatId: `group:${FAMILY_DID}`,
              conversationName: "The Family",
              messageId: badges.familyId,
              author: "Priya",
              preview: badges.familyPreview,
              createdAt: badges.familyAt,
              mine: false,
            },
            {
              chatId: "contact:did:plc:priya",
              conversationName: "Priya",
              messageId: badges.priyaId,
              author: "Priya",
              preview: badges.priyaPreview,
              createdAt: badges.priyaAt,
              mine: false,
            },
          ],
          blockers: [],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        messages: [
          {
            id: "thread-1",
            chatId: url.searchParams.get("chat"),
            author: "Priya",
            authorDid: "did:plc:priya",
            text: "Hello",
            when: "09:12",
            mine: false,
            createdAt: "2026-12-26T09:12:00.000Z",
          },
        ],
        blockers: [],
      }),
    });
  });

  const read = await mockReadState(page, {
    notices: () => badges.notices,
    inbox: () => [
      {
        chatId: `group:${FAMILY_DID}`,
        conversationName: "The Family",
        messageId: badges.familyId,
        author: "Priya",
        preview: badges.familyPreview,
        createdAt: badges.familyAt,
        mine: false,
      },
      {
        chatId: "contact:did:plc:priya",
        conversationName: "Priya",
        messageId: badges.priyaId,
        author: "Priya",
        preview: badges.priyaPreview,
        createdAt: badges.priyaAt,
        mine: false,
      },
    ],
  });
  return { badges, read };
}

test("phone Messages and Groups badges follow last-opened times", async ({ page }) => {
  const { badges, read } = await mockSignedIn(page);
  read.delayMs = 1200;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.getByRole("navigation", { name: "Phone sections" })).toBeVisible();
  await expect(page.getByTestId("messages-tab-count-loading")).toHaveCount(0);
  await expect(page.getByTestId("groups-tab-count-loading")).toHaveCount(0);
  await expect(page.getByTestId("notifications-count-loading")).toHaveCount(0);
  await expect(page.getByText("…", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("messages-tab-count")).toHaveCount(0);
  await expect(page.getByTestId("groups-tab-count")).toHaveCount(0);

  badges.priyaId = "priya-2";
  badges.priyaPreview = "The picnic photos are ready.";
  badges.priyaAt = later();
  badges.familyId = "family-2";
  badges.familyPreview = "Dessert is at seven.";
  badges.familyAt = later();
  badges.notices = [
    ...badges.notices,
    {
      id: "moment:new",
      kind: "moment",
      title: "Priya",
      preview: "Priya posted in The Family",
      createdAt: later(),
    },
  ];

  await expect(page.getByTestId("messages-tab-count")).toHaveText("2", { timeout: 8000 });
  await expect(page.getByTestId("groups-tab-count")).toHaveText("1", { timeout: 8000 });

  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveText("1");
  await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("messages-tab-count")).toHaveText("1");

  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByTestId("notifications-count")).toHaveCount(0);
  await expect(page.getByTestId("groups-tab-count")).toHaveCount(0);

  await page.getByRole("button", { name: "Messages" }).click();
  badges.priyaId = "priya-3";
  badges.priyaPreview = "See you at the park.";
  badges.priyaAt = later();
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveText("1", { timeout: 8000 });
  await expect(page.getByTestId("messages-tab-count")).toHaveText("2");

  read.fail = true;
  await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
  await page.getByRole("button", { name: "Back to chats" }).click();
  await expect(page.getByTestId("unread-contact:did:plc:priya")).toHaveText("1", { timeout: 8000 });
});

test("phone Groups badge ignores unread messages", async ({ page }) => {
  const { badges } = await mockSignedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.getByRole("navigation", { name: "Phone sections" })).toBeVisible();
  await expect(page.getByTestId("messages-tab-count")).toHaveCount(0);
  await expect(page.getByTestId("groups-tab-count")).toHaveCount(0);

  badges.familyId = "family-only";
  badges.familyPreview = "Dessert is at seven.";
  badges.familyAt = later();

  await expect(page.getByTestId("messages-tab-count")).toHaveText("1", { timeout: 8000 });
  await expect(page.getByTestId("groups-tab-count")).toHaveCount(0);
});
