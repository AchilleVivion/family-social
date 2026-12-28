import { expect, test, type Page } from "@playwright/test";
import { mockReadState } from "./read-state-mock";

const FAMILY_DID = "did:plc:nl5y4jupavzzoztaodxcmm5k";
const SELF_DID = "did:plc:testfamily";

async function mockOwnMoment(page: Page) {
  const moments = [
    {
      id: "moment-self",
      groupDid: FAMILY_DID,
      groupName: "The Family",
      author: "alex.bsky.social",
      authorDid: SELF_DID,
      caption: "My picnic photo",
      when: "now",
      photoUrl: null,
      photoLabel: "",
      createdAt: "2026-12-28T12:00:00.000Z",
      comments: [],
      reactions: [],
      viewerReaction: null,
    },
    {
      id: "moment-priya",
      groupDid: FAMILY_DID,
      groupName: "The Family",
      author: "Priya",
      authorDid: "did:plc:priya",
      caption: "Priya picnic",
      when: "now",
      photoUrl: null,
      photoLabel: "",
      createdAt: "2026-12-28T12:01:00.000Z",
      comments: [],
      reactions: [],
      viewerReaction: null,
    },
  ];

  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ signedIn: true, did: SELF_DID, handle: "alex.bsky.social" }),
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
        ],
        invites: [],
        contactRequests: [],
        canCreateGroup: false,
        inviteCodeRequired: true,
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/feed**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ moments, blockers: [] }),
    });
  });
  await page.route("**/api/family/notifications", async (route) => {
    const notices = moments
      .filter((moment) => moment.authorDid !== SELF_DID)
      .map((moment) => ({
        id: `moment:${moment.id}`,
        kind: "moment" as const,
        title: moment.author,
        preview: `${moment.author} posted in ${moment.groupName}`,
        createdAt: moment.createdAt,
      }));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        invites: [],
        contactRequests: [],
        notices,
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [], messages: [], blockers: [] }),
    });
  });
  await mockReadState(page, {
    notices: () =>
      moments
        .filter((moment) => moment.authorDid !== SELF_DID)
        .map((moment) => ({
          id: `moment:${moment.id}`,
          kind: "moment",
          title: moment.author,
          preview: `${moment.author} posted in ${moment.groupName}`,
          createdAt: moment.createdAt,
        })),
  });
}

test("own moment does not appear as a notice", async ({ page }) => {
  await mockOwnMoment(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByText("My picnic photo")).toBeVisible();
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText("Priya posted in The Family")).toBeVisible();
  await expect(page.getByText("alex posted in The Family")).toHaveCount(0);
  await expect(page.getByText("alex.bsky.social posted in The Family")).toHaveCount(0);
});

test("joining a group lists the other member as a contact without an invite", async ({ page }) => {
  let joined = false;
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ signedIn: true, did: SELF_DID, handle: "alex.bsky.social" }),
    });
  });
  await page.route("**/api/family", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        groups: joined
          ? [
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
            ]
          : [],
        conversations: joined
          ? [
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
            ]
          : [],
        invites: joined
          ? []
          : [
              {
                groupDid: FAMILY_DID,
                handle: "the-family.family-social-group-host.fly.dev",
                name: "The Family",
                message: "FamilySocial group invite",
                createdAt: "2026-12-28T10:00:00.000Z",
              },
            ],
        contactRequests: [],
        canCreateGroup: false,
        inviteCodeRequired: true,
        blockers: [],
      }),
    });
  });
  await page.route("**/api/family/invite", async (route) => {
    joined = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/family/notifications", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        invites: joined
          ? []
          : [
              {
                groupDid: FAMILY_DID,
                handle: "the-family.family-social-group-host.fly.dev",
                name: "The Family",
                message: "FamilySocial group invite",
                createdAt: "2026-12-28T10:00:00.000Z",
              },
            ],
        contactRequests: [],
        notices: joined
          ? []
          : [
              {
                id: `invite:${FAMILY_DID}`,
                kind: "invite",
                title: "The Family",
                preview: "FamilySocial group invite",
                createdAt: "2026-12-28T10:00:00.000Z",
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [], messages: [], blockers: [] }),
    });
  });
  await mockReadState(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Notifications" }).click();
  await page.getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Priya/ })).toBeVisible();
  await expect(page.getByText("Contact request")).toHaveCount(0);
});

test("an existing member sees a new group contact in Messages without reloading", async ({
  page,
}) => {
  let memberJoined = false;
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ signedIn: true, did: SELF_DID, handle: "alex.bsky.social" }),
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
            memberCount: memberJoined ? 2 : 1,
            kind: "famileo",
            momentsSpace: `at:space/${FAMILY_DID}/social.grain.group.pool/self`,
            messengerSpace: `at:space/${FAMILY_DID}/social.kinspaces.community/chat`,
          },
        ],
        conversations: memberJoined
          ? [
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
            ]
          : [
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
        notices: [],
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [], messages: [], blockers: [] }),
    });
  });
  await mockReadState(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Messages" }).click();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /The Family/ })).toBeVisible();
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Priya/ })).toHaveCount(0);

  memberJoined = true;
  await expect(page.getByTestId("chat-list").getByRole("button", { name: /Priya/ })).toBeVisible({
    timeout: 8000,
  });
  await expect(page.getByText("Contact request")).toHaveCount(0);
});

test("the service worker is registered on a phone-width page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        if (!("serviceWorker" in navigator)) return false;
        const registration = await navigator.serviceWorker.getRegistration("/");
        return Boolean(registration?.active || registration?.installing || registration?.waiting);
      }),
    )
    .toBe(true);
});
