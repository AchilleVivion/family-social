import { expect, test, type Page } from "@playwright/test";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";
const PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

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
            viewerIsAdmin: true,
            viewerCanInvite: true,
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
            handle: "priya.bsky.social",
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        moments: [
          {
            id: "m-family",
            groupDid: FAMILY_DID,
            groupName: "The Family",
            author: "testchichou1.bsky.social",
            authorDid: "did:plc:jp2dmvbgy725j7d5bxuz5ne2",
            caption: "Sunday roast is on.",
            when: "Today",
            photoUrl: PHOTO,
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
        ],
        blockers: [],
      }),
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ messages: [], blockers: [] }),
    });
  });
}

async function openFamilyFeed(page: Page) {
  await mockSignedIn(page);
  await page.goto("/");
  await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();
}

test("desktop moments feed supports members, share, react, comments, photo, and refresh", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page);

  await page.getByRole("button", { name: "Refresh feed" }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();

  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await expect(page.getByRole("heading", { name: "The Family members" })).toBeVisible();
  await expect(page.getByTestId("member-list").getByText("Administrator")).toBeVisible();
  await expect(page.getByRole("button", { name: "Invite Priya" })).toBeVisible();
  await page.getByLabel("Bluesky handle").fill("cousin.bsky.social");
  await page.getByRole("dialog", { name: "The Family members" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Share a moment" }).click();
  await page.getByPlaceholder("Share a moment in The Family").fill("Pie is cooling.");
  await page.getByLabel("Add a photo").setInputFiles({
    name: "pie.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(page.getByTestId("photo-preview")).toBeVisible();
  await page.getByRole("dialog", { name: "Share a moment" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "React" }).click();
  await page.getByRole("listbox", { name: "Choose a reaction" }).getByRole("button", { name: "😂" }).click();

  await page.getByTestId("moment-card").locator(".moment-open").click();
  await expect(page.getByTestId("moment-modal")).toBeVisible();
  await expect(page.getByTestId("comment-list").getByText("Save me a plate.")).toBeVisible();
  await page.getByTestId("moment-modal").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: /Comment/ }).click();
  await expect(page.getByRole("textbox", { name: "Comment" })).toBeFocused();
  await page.getByRole("textbox", { name: "Comment" }).fill("On my way.");
  await page.getByTestId("moment-modal").getByRole("button", { name: "Close" }).click();

  await page.getByTestId("moment-card").locator(".moment-photo-button").click();
  await expect(page.getByTestId("photo-lightbox")).toBeVisible();
  const stage = page.getByTestId("photo-lightbox-stage");
  await stage.hover();
  await page.mouse.wheel(0, -120);
  await stage.dispatchEvent("pointerdown", { clientX: 40, clientY: 40, pointerId: 1 });
  await stage.dispatchEvent("pointermove", { clientX: 80, clientY: 70, pointerId: 1 });
  await page.getByRole("dialog", { name: "Photo" }).getByRole("button", { name: "Close" }).click();
});

test("phone moments feed opens the member list and comment modal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByRole("button", { name: "2 members", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await expect(page.getByTestId("member-list")).toBeVisible();
  await page.getByRole("dialog", { name: "The Family members" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /Comment/ }).click();
  await expect(page.getByTestId("moment-modal")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Comment" })).toBeFocused();
});

test("notifications can accept a group invite", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockSignedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByTestId("moments-feed").getByTestId("invite-notifications")).toBeVisible();
  await page.getByTestId("moments-feed").getByRole("button", { name: "Accept" }).click();
});
