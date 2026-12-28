import { expect, test, type Page } from "@playwright/test";
import { mockReadState } from "./read-state-mock";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";

type CreateMock = {
  delayMs: number;
  fail: boolean;
  lastBody: Record<string, unknown> | null;
  inviteCodeRequired: boolean;
};

async function mockSignedIn(
  page: Page,
  options: { inviteCodeRequired?: boolean } = {},
): Promise<CreateMock> {
  const mock: CreateMock = {
    delayMs: 0,
    fail: false,
    lastBody: null,
    inviteCodeRequired: options.inviteCodeRequired ?? true,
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
        ],
        invites: [],
        contactRequests: [],
        canCreateGroup: false,
        inviteCodeRequired: mock.inviteCodeRequired,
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
        notices: [],
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/contacts", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ did: "did:plc:newcontact", blockers: [] }),
    });
  });
  await page.route("**/api/family/feed**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        moments: [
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
        ],
        blockers: [],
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
        body: JSON.stringify({ items: [], blockers: [] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ messages: [], blockers: [] }),
    });
  });
  await page.route("**/api/family/groups", async (route) => {
    mock.lastBody = route.request().postDataJSON() as Record<string, unknown>;
    if (mock.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, mock.delayMs));
    }
    if (mock.fail) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "founders only" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        group: {
          did: "did:plc:newgroup",
          handle: "fs-aaaaaaaaaaaaaaaa.family-social-group-host.fly.dev",
          name: mock.lastBody.displayName,
          description: "",
          memberCount: 1,
          kind: mock.lastBody.kind,
          momentsSpace: null,
          messengerSpace: null,
        },
        blockers: [],
      }),
    });
  });
  await mockReadState(page);
  return mock;
}

function menu(page: Page) {
  return page.getByRole("complementary", { name: "Menu and groups" });
}

test("desktop menu drops Moments and the create-group section", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(menu(page).getByRole("button", { name: "Moments", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Create a group" })).toHaveCount(0);
  await expect(page.getByLabel("Address")).toHaveCount(0);
  await expect(menu(page).getByRole("button", { name: "Create a moments group" })).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Messages" }).getByRole("button", {
      name: "Create a messages group",
    }),
  ).toBeVisible();
});

test("the moments plus opens a create modal without an address field", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await menu(page).getByRole("button", { name: "Create a moments group" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a moments group" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Name")).toBeVisible();
  await expect(dialog.getByLabel("Address")).toHaveCount(0);
  await expect(dialog.getByLabel("Invite code")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("the chats plus opens a messages create modal", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page
    .getByRole("complementary", { name: "Messages" })
    .getByRole("button", { name: "Create a messages group" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Create a messages group" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Name")).toBeVisible();
  await expect(dialog.getByLabel("Address")).toHaveCount(0);
  await expect(dialog.getByText("This group stays in the chat list.")).toBeVisible();
});

test("creating a moments group sends the name and no address", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.delayMs = 800;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await menu(page).getByRole("button", { name: "Create a moments group" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a moments group" });
  await dialog.getByLabel("Name").fill("Cousins");
  await dialog.getByRole("button", { name: "Create group" }).click();
  await expect(dialog.getByRole("button", { name: "Creating…" })).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(mock.lastBody).toMatchObject({ displayName: "Cousins", kind: "famileo" });
  expect(mock.lastBody).not.toHaveProperty("address");
});

test("a failed create stays visible in the modal", async ({ page }) => {
  const mock = await mockSignedIn(page);
  mock.fail = true;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await page
    .getByRole("complementary", { name: "Messages" })
    .getByRole("button", { name: "Create a messages group" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Create a messages group" });
  await dialog.getByLabel("Name").fill("Weekend chat");
  await dialog.getByRole("button", { name: "Create group" }).click();
  await expect(dialog.getByTestId("create-group-error")).toHaveText("founders only");
  await expect(dialog).toBeVisible();
  expect(mock.lastBody).toMatchObject({
    displayName: "Weekend chat",
    kind: "messenger-only",
  });
});

test("invite code is omitted when the host does not require one", async ({ page }) => {
  await mockSignedIn(page, { inviteCodeRequired: false });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await menu(page).getByRole("button", { name: "Create a moments group" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a moments group" });
  await expect(dialog.getByLabel("Name")).toBeVisible();
  await expect(dialog.getByLabel("Invite code")).toHaveCount(0);
  await expect(dialog.getByLabel("Address")).toHaveCount(0);
});

test("phone group and chat lists keep the same plus actions", async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Groups" }).click();
  await expect(menu(page).getByRole("button", { name: "Moments", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Create a group" })).toHaveCount(0);
  await menu(page).getByRole("button", { name: "Create a moments group" }).click();
  await expect(page.getByRole("dialog", { name: "Create a moments group" })).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Address")).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByRole("button", { name: "Create a messages group" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a messages group" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Name")).toBeVisible();
  await expect(dialog.getByLabel("Address")).toHaveCount(0);
});
