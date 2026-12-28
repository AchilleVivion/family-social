import { expect, test, type Page } from "@playwright/test";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";
const PHONE = { width: 390, height: 844 };

type HandleMock = {
  inviteBodies: Array<{ group?: string; handle?: string }>;
  contactBodies: Array<{ handle?: string }>;
  inviteDelayMs: number;
  contactDelayMs: number;
};

async function mockSignedIn(page: Page): Promise<HandleMock> {
  const mock: HandleMock = {
    inviteBodies: [],
    contactBodies: [],
    inviteDelayMs: 0,
    contactDelayMs: 0,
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
            memberCount: 3,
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
            id: "contact:did:plc:cousin",
            kind: "contact",
            name: "cousin.bsky.social",
            handle: "cousin.bsky.social",
            did: "did:plc:cousin",
          },
          {
            id: "contact:did:plc:custom",
            kind: "contact",
            name: "nina.example.com",
            handle: "nina.example.com",
            did: "did:plc:custom",
          },
        ],
        invites: [],
        contactRequests: [
          {
            groupDid: "",
            did: "did:plc:aunt",
            space: "at:space/did:plc:aunt/social.familysocial.contact.chat/did:plc:testfamily",
            handle: "aunt.bsky.social",
            name: "aunt.bsky.social",
            message: "FamilySocial contact request from aunt.bsky.social",
            createdAt: "2026-12-28T12:00:00.000Z",
          },
        ],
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
        contactRequests: [
          {
            groupDid: "",
            did: "did:plc:aunt",
            space: "at:space/did:plc:aunt/social.familysocial.contact.chat/did:plc:testfamily",
            handle: "aunt.bsky.social",
            name: "aunt.bsky.social",
            message: "FamilySocial contact request from aunt.bsky.social",
            createdAt: "2026-12-28T12:00:00.000Z",
          },
        ],
        notices: [
          {
            id: "moment:m-family",
            kind: "moment",
            title: "testchichou1.bsky.social",
            preview: "testchichou1.bsky.social posted in The Family",
            createdAt: "2026-12-25T12:00:00.000Z",
          },
        ],
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/feed**", async (route) => {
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
            photoUrl: null,
            photoLabel: "Sunday roast is on.",
            createdAt: "2026-12-25T12:00:00.000Z",
            comments: [
              {
                id: "c-family",
                author: "nina.example.com",
                authorDid: "did:plc:custom",
                text: "Save me a plate.",
                when: "Today",
                createdAt: "2026-12-25T12:10:00.000Z",
              },
            ],
            reactions: [],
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
        viewerIsAdmin: true,
        viewerDid: "did:plc:testfamily",
        members: [
          { did: "did:plc:testfamily", handle: "alex.bsky.social", isAdmin: true },
          { did: "did:plc:them", handle: "them.bsky.social", isAdmin: false },
          { did: "did:plc:custom", handle: "nina.example.com", isAdmin: false },
        ],
      }),
    });
  });
  await page.route("**/api/family/invite", async (route) => {
    mock.inviteBodies.push(route.request().postDataJSON() as { group?: string; handle?: string });
    if (mock.inviteDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, mock.inviteDelayMs));
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/contacts", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    mock.contactBodies.push(route.request().postDataJSON() as { handle?: string });
    if (mock.contactDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, mock.contactDelayMs));
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ did: "did:plc:newcontact", blockers: [] }),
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
  return mock;
}

test.describe("implicit Bluesky handle suffix", () => {
  test.describe("sign-in", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("sign-in accepts a short name, a full handle, and another domain", async ({
      page,
    }) => {
      const bodies: Array<{ handle?: string }> = [];
      await page.route("**/api/auth/login", async (route) => {
        bodies.push(route.request().postDataJSON() as { handle?: string });
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            authorizeUrl: "https://bsky.social/oauth/authorize?family-social=signin",
          }),
        });
      });
      await page.route("https://bsky.social/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>Bluesky sign-in</body></html>",
        });
      });

      await page.setViewportSize(PHONE);
      for (const typed of ["alice", "alice.bsky.social", "nina.example.com"]) {
        await page.goto("/");
        await page.getByLabel("Handle").fill(typed);
        await page.getByRole("button", { name: "Sign in with Atmosphere" }).click();
        await expect(page.getByRole("button", { name: "Continuing…" })).toBeVisible();
        await page.waitForURL("https://bsky.social/oauth/authorize?family-social=signin");
      }
      expect(bodies).toEqual([
        { handle: "alice.bsky.social" },
        { handle: "alice.bsky.social" },
        { handle: "nina.example.com" },
      ]);
    });
  });

  test("phone screens hide .bsky.social and keep other domains visible", async ({
    page,
  }) => {
    await mockSignedIn(page);
    await page.setViewportSize(PHONE);
    await page.goto("/");

    await page.getByRole("button", { name: "Groups" }).click();
    await expect(page.getByText("@alex", { exact: true })).toBeVisible();
    await expect(page.getByText(".bsky.social")).toHaveCount(0);
    await expect(
      page.getByText("the-family.family-social-group-host.fly.dev"),
    ).toBeVisible();

    await page
      .getByRole("complementary", { name: "Menu and groups" })
      .getByRole("button", { name: /The Family/ })
      .click();
    await expect(page.getByText("testchichou1", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Comment/ }).click();
    await expect(page.getByTestId("comment-list").getByText("nina.example.com")).toBeVisible();
    await page.getByTestId("moment-modal").getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "3 members", exact: true }).click();
    await expect(page.getByTestId("member-list").getByText("@alex", { exact: true })).toBeVisible();
    await expect(page.getByTestId("member-list").getByText("@them", { exact: true })).toBeVisible();
    await expect(
      page.getByTestId("member-list").getByText("@nina.example.com", { exact: true }),
    ).toBeVisible();
    await page.getByRole("dialog", { name: "The Family members" }).getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "Messages" }).click();
    await expect(page.getByTestId("chat-list").getByRole("button", { name: /^cousin/ })).toBeVisible();
    await expect(
      page.getByTestId("chat-list").getByRole("button", { name: /nina\.example\.com/ }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Groups" }).click();
    await page.getByRole("button", { name: "Profile" }).click();
    await expect(page.locator(".detail-card").getByText("@alex", { exact: true })).toBeVisible();
    await expect(page.getByText("did:plc:testfamily")).toBeVisible();

    await page.getByRole("button", { name: "Groups" }).click();
    await page.getByRole("button", { name: "Notifications" }).click();
    await expect(page.getByText("Contact request from aunt")).toBeVisible();
    await expect(page.getByText("testchichou1 posted in The Family")).toBeVisible();
    await expect(page.getByText(".bsky.social")).toHaveCount(0);
  });

  test("invite and contact fields complete short names and keep full handles", async ({
    page,
  }) => {
    const mock = await mockSignedIn(page);
    mock.inviteDelayMs = 800;
    mock.contactDelayMs = 800;
    await page.setViewportSize(PHONE);
    await page.goto("/");

    await page.getByRole("button", { name: "Groups" }).click();
    await page
      .getByRole("complementary", { name: "Menu and groups" })
      .getByRole("button", { name: /The Family/ })
      .click();
    await page.getByRole("button", { name: "3 members", exact: true }).click();
    const members = page.getByRole("dialog", { name: "The Family members" });

    for (const typed of ["cousin", "priya.bsky.social", "nina.example.com"]) {
      await members.getByLabel("Bluesky handle").fill(typed);
      await members.getByRole("button", { name: "Invite handle" }).click();
      await expect(members.locator(".invite-handle").getByRole("button", { name: "Inviting…" })).toBeVisible();
      await expect(members.getByText(/Invite sent to /)).toBeVisible();
      await expect(members.getByText(".bsky.social")).toHaveCount(0);
    }
    expect(mock.inviteBodies.map((body) => body.handle)).toEqual([
      "cousin.bsky.social",
      "priya.bsky.social",
      "nina.example.com",
    ]);
    await expect(members.getByText("Invite sent to nina.example.com.")).toBeVisible();
    await members.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "Messages" }).click();
    await page.getByRole("button", { name: "Create a messages group" }).click();
    const dialog = page.getByRole("dialog", { name: "Create a messages group" });
    for (const typed of ["aunt", "uncle.bsky.social", "nina.example.com"]) {
      await dialog.getByLabel("Bluesky handle").fill(typed);
      await dialog.getByRole("button", { name: "Send request" }).click();
      await expect(dialog.getByRole("button", { name: "Sending…" })).toBeDisabled();
      await expect(dialog.getByTestId("contact-request-status")).not.toHaveText(/bsky\.social/);
      await expect(dialog.getByTestId("contact-request-status")).toHaveText(/Contact request sent/);
    }
    expect(mock.contactBodies.map((body) => body.handle)).toEqual([
      "aunt.bsky.social",
      "uncle.bsky.social",
      "nina.example.com",
    ]);
  });
});
