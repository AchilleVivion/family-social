import { expect, test, type Page } from "@playwright/test";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";

type UpdatesMock = {
  conversationDelayMs: number;
  conversationFail: boolean;
  contactFail: boolean;
  deleteDelayMs: number;
  notices: Array<{
    id: string;
    kind: "invite" | "contact-request" | "moment";
    title: string;
    preview: string;
    createdAt: string;
  }>;
  contactRequests: Array<{
    groupDid: string;
    handle: string;
    name: string;
    message: string;
    createdAt: string;
  }>;
};

async function mockSignedIn(page: Page): Promise<UpdatesMock> {
  const mock: UpdatesMock = {
    conversationDelayMs: 0,
    conversationFail: false,
    contactFail: false,
    deleteDelayMs: 0,
    notices: [],
    contactRequests: [],
  };
  let familyConversationName = "The Family";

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
            name: familyConversationName,
            description: "Moments group",
            memberCount: 2,
            kind: "famileo",
            momentsSpace: `at:space/${FAMILY_DID}/social.grain.group.pool/self`,
            messengerSpace: `at:space/${FAMILY_DID}/social.kinspaces.community/chat`,
            viewerIsAdmin: true,
            viewerCanInvite: true,
          },
        ],
        conversations: [
          {
            id: "contact:did:plc:priya",
            kind: "contact",
            name: "Priya",
            did: "did:plc:priya",
            lastMessageAt: "2026-12-26T08:00:00.000Z",
          },
          {
            id: `group:${FAMILY_DID}`,
            kind: "famileo-group",
            name: familyConversationName,
            groupDid: FAMILY_DID,
            viewerIsAdmin: true,
            lastMessageAt: "2026-12-26T11:00:00.000Z",
          },
          {
            id: "group:did:plc:cousins",
            kind: "messenger-group",
            name: "Cousins",
            groupDid: "did:plc:cousins",
            viewerIsAdmin: true,
            lastMessageAt: "2026-12-26T09:00:00.000Z",
          },
        ],
        invites: [],
        contactRequests: mock.contactRequests,
        canCreateGroup: true,
        inviteCodeRequired: false,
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
        contactRequests: mock.contactRequests,
        notices: mock.notices,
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
  await page.route("**/api/family/members**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        viewerCanInvite: true,
        viewerIsAdmin: true,
        viewerDid: "did:plc:testfamily",
        members: [
          { did: "did:plc:testfamily", handle: "alex.bsky.social", isAdmin: true },
          { did: "did:plc:them", handle: "them.bsky.social", isAdmin: false },
        ],
      }),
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
              messageId: "family-1",
              author: "Priya",
              preview: "Latest family note",
              createdAt: "2026-12-26T11:00:00.000Z",
              mine: false,
            },
            {
              chatId: "group:did:plc:cousins",
              conversationName: "Cousins",
              messageId: "cousins-1",
              author: "Priya",
              preview: "Cousins later",
              createdAt: "2026-12-26T09:00:00.000Z",
              mine: false,
            },
            {
              chatId: "contact:did:plc:priya",
              conversationName: "Priya",
              messageId: "priya-1",
              author: "Priya",
              preview: "Older contact note",
              createdAt: "2026-12-26T08:00:00.000Z",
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
      body: JSON.stringify({ messages: [], blockers: [] }),
    });
  });
  await page.route("**/api/family/conversation", async (route) => {
    if (mock.conversationDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, mock.conversationDelayMs));
    }
    if (mock.conversationFail) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Could not save that conversation." }),
      });
      return;
    }
    const contentType = route.request().headers()["content-type"] ?? "";
    if (contentType.includes("multipart/form-data")) {
      const body = route.request().postData() ?? "";
      const match = body.match(/name="name"\r\n\r\n([^\r\n]+)/);
      if (match?.[1]) familyConversationName = match[1];
    } else {
      const body = route.request().postDataJSON() as { name?: string };
      if (body.name) familyConversationName = body.name;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/contacts", async (route) => {
    if (mock.contactFail) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Could not find an Atmosphere account for that handle." }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ did: "did:plc:newcontact", blockers: [] }),
    });
  });
  await page.route("**/api/family/groups**", async (route) => {
    if (route.request().method() === "DELETE") {
      if (mock.deleteDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, mock.deleteDelayMs));
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }
    await route.fallback();
  });
  await page.route("**/api/family/invite", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  return mock;
}

test("opening Profile clears the selected group highlight", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  const menu = page.getByRole("complementary", { name: "Menu and groups" });
  await menu.getByRole("button", { name: /The Family/ }).click();
  await expect(menu.getByRole("button", { name: /The Family/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await expect(menu.getByRole("button", { name: /The Family/ })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
});

test("messages list is sorted by last message and settings change language and theme", async ({
  page,
}) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /The Family/ })).toBeVisible();

  const names = await page.getByTestId("chat-list").locator(".group-name").allTextContents();
  expect(names).toEqual(["The Family", "Cousins", "Priya"]);

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Language").selectOption("fr");
  await expect(page.getByRole("heading", { name: "Réglages" })).toBeVisible();
  await page.getByLabel("Thème de couleur").selectOption("ocean");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "ocean");
});

test("conversation settings save with a pending button and restore on failure", async ({
  page,
}) => {
  const mock = await mockSignedIn(page);
  mock.conversationDelayMs = 800;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByTestId("chat-list").getByRole("button", { name: /The Family/ }).click();
  await page.getByTestId("conversation-settings").click();
  const dialog = page.getByTestId("conversation-settings-modal");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Conversation name").fill("Family chat");
  await dialog.getByRole("button", { name: "🏠" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("button", { name: "Saving…" })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Messages" }).getByRole("heading", { name: "Family chat" })).toBeVisible();

  mock.conversationFail = true;
  await page.getByTestId("conversation-settings").click();
  await page.getByTestId("conversation-settings-modal").getByLabel("Conversation name").fill("Broken");
  await page.getByTestId("conversation-settings-modal").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Could not save that conversation.")).toBeVisible();
});

test("messages plus can request a contact and notifications accept it", async ({ page }) => {
  const mock = await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page.getByRole("button", { name: "Create a messages group" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a messages group" });
  await dialog.getByLabel("Bluesky handle").fill("cousin.bsky.social");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog.getByText("Contact request sent.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  mock.contactRequests = [
    {
      groupDid: "did:plc:contactreq",
      handle: "dm-abcd.family-social-group-host.fly.dev",
      name: "Chat with cousin",
      message: "FamilySocial contact chat",
      createdAt: "2026-12-26T12:00:00.000Z",
    },
  ];
  mock.notices = [
    {
      id: "contact:did:plc:contactreq",
      kind: "contact-request",
      title: "Chat with cousin",
      preview: "Contact request",
      createdAt: "2026-12-26T12:00:00.000Z",
    },
  ];
  await expect(page.getByTestId("notifications-count")).toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId("message-toast")).toBeVisible();
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByTestId("contact-request-notifications")).toBeVisible();
  await page.getByTestId("contact-request-notifications").getByRole("button", { name: "Accept" }).click();
});

test("a group admin can remove a messages group", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.deleteDelayMs = 800;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  page.on("dialog", (dialog) => dialog.accept());

  await page.getByTestId("chat-list").getByRole("button", { name: /The Family/ }).click();
  await page.getByTestId("conversation-settings").click();
  await page.getByRole("button", { name: "Remove group" }).click();
  await expect(page.getByRole("button", { name: "Removing…" })).toBeVisible();
  await expect(page.getByTestId("conversation-settings-modal")).toBeHidden();
});

test("phone conversation settings and empty notifications are reachable", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
  await page.getByTestId("conversation-settings").click();
  await expect(page.getByTestId("conversation-settings-modal")).toBeVisible();
  await page.getByTestId("conversation-settings-modal").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByLabel("Language")).toBeVisible();
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByRole("main").getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(page.getByText("No notifications yet.")).toBeVisible();
  await expect(page.getByText("No moments yet in this view.")).toHaveCount(0);
});

test("contact request failure stays visible", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.contactFail = true;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Create a messages group" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a messages group" });
  await dialog.getByLabel("Bluesky handle").fill("missing.bsky.social");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog.getByTestId("create-group-error")).toBeVisible();
});
