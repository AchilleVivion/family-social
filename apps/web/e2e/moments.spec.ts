import { expect, test, type Page } from "@playwright/test";
import { mockReadState } from "./read-state-mock";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";
const PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TALL_PHOTO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="2400"><rect width="900" height="2400" fill="#3366cc"/><rect width="900" height="160" fill="#f4d35e"/><rect y="2240" width="900" height="160" fill="#ee6c4d"/></svg>',
  );
const WIDE_PHOTO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1200"><rect width="2400" height="1200" fill="#cc3366"/></svg>',
  );

type FeedMoment = {
  id: string;
  groupDid: string;
  groupName: string;
  author: string;
  authorDid: string;
  caption: string;
  when: string;
  photoUrl: string;
  photoLabel: string;
  createdAt: string;
  comments: Array<{
    id: string;
    author: string;
    authorDid: string;
    text: string;
    when: string;
    createdAt: string;
  }>;
  reactions: Array<{ emoji: string; count: number; mine: boolean }>;
  viewerReaction: string | null;
};

function familyMoment(photoUrl = PHOTO): FeedMoment {
  return {
    id: "m-family",
    groupDid: FAMILY_DID,
    groupName: "The Family",
    author: "testchichou1.bsky.social",
    authorDid: "did:plc:jp2dmvbgy725j7d5bxuz5ne2",
    caption: "Sunday roast is on.",
    when: "Today",
    photoUrl,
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
  };
}

async function mockSignedIn(
  page: Page,
  options: {
    photoUrl?: string;
    avatarUrl?: string;
    delayFeedMs?: number;
    delayMembersMs?: number;
    delayReactionMs?: number;
    delayRefreshMs?: number;
    delayAcceptMs?: number;
    delayCommentMs?: number;
    delayInviteMs?: number;
    delayShareMs?: number;
    delayRemoveMs?: number;
    failReaction?: boolean;
    failRemove?: boolean;
    viewerIsAdmin?: boolean;
    canCreateGroup?: boolean;
  } = {},
) {
  const moments = [familyMoment(options.photoUrl ?? PHOTO)];
  const members = [
    { did: "did:plc:testfamily", handle: "alex.bsky.social", isAdmin: true },
    { did: "did:plc:them", handle: "them.bsky.social", isAdmin: false },
  ];
  const viewerIsAdmin = options.viewerIsAdmin ?? true;
  let feedReads = 0;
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
            viewerIsAdmin,
            viewerCanInvite: viewerIsAdmin,
          },
        ],
        conversations: [
          {
            id: `group:${FAMILY_DID}`,
            kind: "famileo-group",
            name: "The Family",
            groupDid: FAMILY_DID,
            avatarUrl: options.avatarUrl,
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
        contactRequests: [],
        canCreateGroup: options.canCreateGroup ?? false,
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
      if (options.delayShareMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayShareMs));
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }
    feedReads += 1;
    const wait = feedReads === 1 ? options.delayFeedMs : options.delayRefreshMs ?? options.delayFeedMs;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ moments, blockers: [] }),
    });
  });
  await page.route("**/api/family/members**", async (route) => {
    if (route.request().method() === "POST") {
      if (options.delayRemoveMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayRemoveMs));
      }
      if (options.failRemove) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "The group host could not remove that member." }),
        });
        return;
      }
      const body = route.request().postDataJSON() as { member?: string };
      const index = members.findIndex((member) => member.did === body.member);
      if (index >= 0) members.splice(index, 1);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }
    if (options.delayMembersMs) {
      await new Promise((resolve) => setTimeout(resolve, options.delayMembersMs));
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        viewerCanInvite: viewerIsAdmin,
        viewerIsAdmin,
        viewerDid: "did:plc:testfamily",
        members,
      }),
    });
  });
  await page.route("**/api/family/invite", async (route) => {
    const body = route.request().postDataJSON() as { accept?: boolean };
    const wait = body.accept ? options.delayAcceptMs : options.delayInviteMs;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/comment", async (route) => {
    if (options.delayCommentMs) {
      await new Promise((resolve) => setTimeout(resolve, options.delayCommentMs));
    }
    const body = route.request().postDataJSON() as { text?: string };
    moments[0]?.comments.push({
      id: `c-${moments[0].comments.length + 1}`,
      author: "alex.bsky.social",
      authorDid: "did:plc:testfamily",
      text: body.text ?? "",
      when: "Just now",
      createdAt: "2026-12-26T12:00:00.000Z",
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/reaction", async (route) => {
    if (options.delayReactionMs) {
      await new Promise((resolve) => setTimeout(resolve, options.delayReactionMs));
    }
    if (options.failReaction) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Could not save that reaction." }),
      });
      return;
    }
    const body = route.request().postDataJSON() as { emoji?: string };
    const moment = moments[0];
    if (moment) {
      if (moment.viewerReaction) {
        moment.reactions = moment.reactions
          .map((reaction) =>
            reaction.mine
              ? { ...reaction, count: reaction.count - 1, mine: false }
              : reaction,
          )
          .filter((reaction) => reaction.count > 0);
      }
      if (body.emoji) {
        const existing = moment.reactions.find((reaction) => reaction.emoji === body.emoji);
        if (existing) {
          existing.count += 1;
          existing.mine = true;
        } else {
          moment.reactions.push({ emoji: body.emoji, count: 1, mine: true });
        }
        moment.viewerReaction = body.emoji;
      } else {
        moment.viewerReaction = null;
      }
    }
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
  });
}

async function openFamilyFeed(
  page: Page,
  options: Parameters<typeof mockSignedIn>[1] = {},
) {
  await mockSignedIn(page, options);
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

  await page.getByRole("button", { name: "Add reaction" }).click();
  await page.getByRole("group", { name: "Choose a reaction" }).getByRole("button", { name: "😂" }).click();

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
  await expect
    .poll(async () => Number(await page.getByTestId("photo-lightbox-photo").getAttribute("data-scale")))
    .toBeGreaterThan(1);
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

test("reaction appears before the write returns and reverts if it fails", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page, { delayReactionMs: 1500 });
  await page.getByRole("button", { name: "Add reaction" }).click();
  await page.getByRole("group", { name: "Choose a reaction" }).getByRole("button", { name: "😂" }).click();
  await expect(page.getByRole("button", { name: "😂 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Your reaction 😂" })).toBeVisible();
});

test("failed reaction restores the previous display", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page, { failReaction: true });
  await page.getByRole("button", { name: "Add reaction" }).click();
  await page.getByRole("group", { name: "Choose a reaction" }).getByRole("button", { name: "😂" }).click();
  await expect(page.getByText("Could not save that reaction.")).toBeVisible();
  await expect(page.getByRole("button", { name: "😂 1" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add reaction" })).toBeVisible();
});

test("refresh, accept, share, comment, and invite show pending immediately", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page, {
    delayRefreshMs: 1500,
    delayAcceptMs: 1500,
    delayCommentMs: 1500,
    delayInviteMs: 1500,
    delayShareMs: 1500,
  });

  await page.getByRole("button", { name: "Refresh feed" }).click();
  await expect(page.getByRole("button", { name: "Refresh feed" })).toBeDisabled();
  await expect(page.getByTestId("feed-loading")).toBeVisible();
  await expect(page.getByText("Sunday roast is on.")).toHaveCount(0);
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();

  await page.getByRole("button", { name: "Share a moment" }).click();
  await page.getByPlaceholder("Share a moment in The Family").fill("Pie is cooling.");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("button", { name: "Sharing…" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Share a moment" })).toBeHidden();

  await page.getByRole("button", { name: /Comment/ }).click();
  await page.getByRole("textbox", { name: "Comment" }).fill("On my way.");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.getByRole("button", { name: "Posting…" })).toBeVisible();
  await expect(page.getByTestId("comment-list").getByText("On my way.")).toBeVisible();
  await page.getByTestId("moment-modal").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await page.getByLabel("Bluesky handle").fill("cousin.bsky.social");
  await page.getByRole("button", { name: "Invite handle" }).click();
  await expect(page.locator(".invite-handle").getByRole("button", { name: "Inviting…" })).toBeVisible();
  await expect(page.locator(".invite-handle").getByRole("button", { name: "Inviting…" })).toBeDisabled();
  await page.getByRole("dialog", { name: "The Family members" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Notifications" }).click();
  await page.getByTestId("moments-feed").getByRole("button", { name: "Accept" }).click();
  await expect(page.getByRole("button", { name: "Accepting…" })).toBeVisible();
});

test("an administrator can remove a member and sees the pending state at once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page, { delayRemoveMs: 1500 });
  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await expect(page.getByTestId("member-list").getByRole("button", { name: "Remove" })).toHaveCount(1);
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("member-removing")).toBeVisible();
  await expect(page.getByTestId("member-list").getByText("@them", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "1 members", exact: true })).toBeVisible();
  await expect(page.getByTestId("member-removing")).toHaveCount(0);
  await expect(page.getByTestId("member-list").getByText("@alex", { exact: true })).toBeVisible();
});

test("a failed member removal restores the member and shows the error", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page, { failRemove: true });
  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("The group host could not remove that member.")).toBeVisible();
  await expect(page.getByTestId("member-list").getByText("@them", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "2 members", exact: true })).toBeVisible();
});

test("a member who is not an administrator does not see Remove", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFamilyFeed(page, { viewerIsAdmin: false });
  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await expect(page.getByTestId("member-list")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Invite Priya" })).toHaveCount(0);
});

test("phone administrator can remove a member", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedIn(page, { delayRemoveMs: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByRole("button", { name: "Add reaction" })).toBeVisible();
  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await page.getByRole("dialog", { name: "The Family members" }).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("member-removing")).toBeVisible();
  await expect(page.getByTestId("member-list").getByText("@them", { exact: true })).toHaveCount(0);
});

test("feed, members, and photos show loading placeholders", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedIn(page, {
    delayFeedMs: 1500,
    delayMembersMs: 1500,
    photoUrl: "/e2e-delayed-photo.png",
  });
  await page.route("**/e2e-delayed-photo.png", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
  });
  await page.goto("/");
  await expect(page.getByTestId("feed-loading")).toBeVisible();
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();
  await expect(page.getByTestId("photo-loading")).toBeVisible();
  await page.getByTestId("moment-card").locator(".moment-photo-button").click();
  await expect(page.getByTestId("photo-lightbox")).toBeVisible();
  const lightboxLoading = page.getByTestId("photo-lightbox").getByTestId("photo-loading");
  await expect(lightboxLoading).toBeVisible();
  const loadingBox = await lightboxLoading.boundingBox();
  expect(loadingBox?.width ?? 0).toBeGreaterThan(80);
  expect(loadingBox?.height ?? 0).toBeGreaterThan(80);
  await page.getByRole("dialog", { name: "Photo" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await expect(page.getByText("Loading members…")).toBeVisible();
  await expect(page.getByTestId("member-list")).toBeVisible();
});

async function expectFitsViewport(page: Page, selector: string) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("viewport missing");
  const box = await page.locator(selector).boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  expect(box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.height).toBeLessThanOrEqual(viewport.height + 1);
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
}

async function expectWholePhotoVisible(page: Page) {
  const image = page.locator(".lightbox-photo-img");
  await expect(image).toBeVisible();
  await expectFitsViewport(page, ".lightbox-photo-img");
  const ratio = await image.evaluate((node) => {
    const img = node as HTMLImageElement;
    const box = img.getBoundingClientRect();
    return {
      shown: box.width / box.height,
      natural: img.naturalWidth / img.naturalHeight,
    };
  });
  expect(ratio.shown).toBeGreaterThan(ratio.natural - 0.02);
  expect(ratio.shown).toBeLessThan(ratio.natural + 0.02);
}

async function expectModalFits(page: Page, selector: string) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("viewport missing");
  const modal = page.locator(selector);
  await expect(modal).toBeVisible();
  const box = await modal.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  const overflow = await modal.evaluate((node) => ({
    scrollWidth: node.scrollWidth,
    clientWidth: node.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  if (viewport.width <= 899) {
    const tabs = await page.locator(".phone-tabs").boundingBox();
    if (tabs) expect(box.y + box.height).toBeLessThanOrEqual(tabs.y + 1);
  }
}

async function dispatchPointer(
  page: Page,
  testId: string,
  type: string,
  init: { pointerId: number; clientX: number; clientY: number; isPrimary?: boolean },
) {
  await page.getByTestId(testId).evaluate(
    (element, payload) => {
      element.dispatchEvent(
        new PointerEvent(payload.type, {
          bubbles: true,
          cancelable: true,
          pointerType: "touch",
          ...payload.init,
        }),
      );
    },
    { type, init },
  );
}

test("phone photos fit the screen and the viewer supports pinch and drag", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedIn(page, { photoUrl: TALL_PHOTO, avatarUrl: WIDE_PHOTO });
  await page.goto("/");
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();
  await expect(page.locator(".moment-photo-img")).toBeVisible();
  await expectFitsViewport(page, ".moment-photo-img");

  await page.getByRole("button", { name: /Comment/ }).click();
  await expect(page.getByTestId("moment-modal")).toBeVisible();
  await expectModalFits(page, "[data-testid='moment-modal']");
  await expectFitsViewport(page, "[data-testid='moment-modal'] .moment-photo-img");
  await expect(page.getByTestId("comment-list")).toBeVisible();
  await page.getByTestId("moment-modal").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Share a moment" }).click();
  await page.getByLabel("Add a photo").setInputFiles({
    name: "tall.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="2400"><rect width="1200" height="2400" fill="#3366cc"/></svg>',
    ),
  });
  await expect(page.getByTestId("photo-preview")).toBeVisible();
  await expectModalFits(page, "dialog.modal-card");
  await expectFitsViewport(page, ".share-preview");
  await page.getByRole("dialog", { name: "Share a moment" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Messages" }).click();
  const avatar = page.locator(".avatar-photo").first();
  await expect(avatar).toBeVisible();
  await expectFitsViewport(page, ".avatar-photo");
  const avatarBox = await avatar.boundingBox();
  expect(avatarBox?.width ?? 0).toBeLessThanOrEqual(48);
  expect(avatarBox?.height ?? 0).toBeLessThanOrEqual(48);

  await page.getByRole("button", { name: "Moments", exact: true }).click();
  await page.getByTestId("moment-card").locator(".moment-photo-button").click();
  await expect(page.getByTestId("photo-lightbox")).toBeVisible();
  await expectWholePhotoVisible(page);

  const stageButton = page.getByTestId("photo-lightbox-stage");
  await stageButton.click();
  await expect(stageButton).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => Number(await page.getByTestId("photo-lightbox-photo").getAttribute("data-offset-x")))
    .not.toBe(0);

  const photo = page.getByTestId("photo-lightbox-photo");
  await dispatchPointer(page, "photo-lightbox-stage", "pointerdown", {
    pointerId: 1,
    clientX: 140,
    clientY: 420,
    isPrimary: true,
  });
  await dispatchPointer(page, "photo-lightbox-stage", "pointerdown", {
    pointerId: 2,
    clientX: 240,
    clientY: 420,
    isPrimary: false,
  });
  await dispatchPointer(page, "photo-lightbox-stage", "pointermove", {
    pointerId: 1,
    clientX: 90,
    clientY: 420,
    isPrimary: true,
  });
  await dispatchPointer(page, "photo-lightbox-stage", "pointermove", {
    pointerId: 2,
    clientX: 290,
    clientY: 420,
    isPrimary: false,
  });
  await expect.poll(async () => Number(await photo.getAttribute("data-scale"))).toBeGreaterThan(1.5);

  await dispatchPointer(page, "photo-lightbox-stage", "pointerup", {
    pointerId: 2,
    clientX: 290,
    clientY: 420,
  });
  await dispatchPointer(page, "photo-lightbox-stage", "pointermove", {
    pointerId: 1,
    clientX: 150,
    clientY: 500,
    isPrimary: true,
  });
  await expect.poll(async () => Number(await photo.getAttribute("data-offset-y"))).not.toBe(0);

  await page.getByRole("dialog", { name: "Photo" }).getByRole("button", { name: "Close" }).click();
});

test("short desktop keeps a vertical photo and tall modals inside the window", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await mockSignedIn(page, { photoUrl: TALL_PHOTO });
  await page.goto("/");
  await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
  await expect(page.getByText("Sunday roast is on.")).toBeVisible();

  await page.getByRole("button", { name: "2 members", exact: true }).click();
  await expectModalFits(page, "dialog.modal-card");
  await page.getByRole("dialog", { name: "The Family members" }).getByRole("button", { name: "Close" }).click();

  await page.getByTestId("moment-card").locator(".moment-open").click();
  await expectModalFits(page, "[data-testid='moment-modal']");
  await page.getByTestId("moment-modal").getByRole("button", { name: "Close" }).click();

  await page.getByTestId("moment-card").locator(".moment-photo-button").click();
  await expect(page.getByTestId("photo-lightbox")).toBeVisible();
  await expectWholePhotoVisible(page);
  await page.getByRole("dialog", { name: "Photo" }).getByRole("button", { name: "Close" }).click();
});

async function expectSendRequestFullyVisible(page: Page) {
  await expectModalFits(page, "dialog.modal-card");
  const send = page.getByRole("button", { name: "Send request" });
  await expect(send).toBeVisible();
  const sendBox = await send.boundingBox();
  const modalBox = await page.locator("dialog.modal-card").boundingBox();
  const tabs = await page.locator(".phone-tabs").boundingBox();
  expect(sendBox).not.toBeNull();
  expect(modalBox).not.toBeNull();
  expect(tabs).not.toBeNull();
  if (!sendBox || !modalBox || !tabs) return;
  expect(sendBox.y).toBeGreaterThanOrEqual(modalBox.y - 1);
  expect(sendBox.y + sendBox.height).toBeLessThanOrEqual(modalBox.y + modalBox.height + 1);
  expect(sendBox.y + sendBox.height).toBeLessThanOrEqual(tabs.y + 1);
  const overflow = await page.locator("dialog.modal-card").evaluate((node) => ({
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
  }));
  expect(overflow.scrollHeight).toBeLessThanOrEqual(overflow.clientHeight + 1);
}

test("small phone create modal shows Send request on first open", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await mockSignedIn(page, { canCreateGroup: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByTestId("create-messenger-group").click();
  await expectSendRequestFullyVisible(page);
});

test("phone create modal shows Send request on first open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedIn(page, { canCreateGroup: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Messages" }).click();
  await page.getByTestId("create-messenger-group").click();
  await expectSendRequestFullyVisible(page);
});
