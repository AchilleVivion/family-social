import { expect, test, type Page } from "@playwright/test";
import { mockReadState } from "./read-state-mock";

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
        notices: [],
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
        body: "event: ready\ndata: {\"ok\":true}\n\n",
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
  await mockReadState(page);
}

async function cookieValue(page: Page, name: string) {
  const cookies = await page.context().cookies();
  const value = cookies.find((cookie) => cookie.name === name)?.value;
  return value ? decodeURIComponent(value) : null;
}

test.describe("copy, cookies, and settings gear", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("login card drops the circled helper copy", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
    await expect(page.getByText("Private family circle")).toHaveCount(0);
    await expect(page.getByText("Cercle familial privé")).toHaveCount(0);
    await expect(page.getByText(/127\.0\.0\.1:3000/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign in with Atmosphere" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create an account" })).toBeVisible();
    await expect(page.getByTestId("cookie-consent")).toBeVisible();
  });

  test("allowing cookies keeps language and theme after reload", async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByTestId("cookie-consent")).toBeVisible();
    await page.getByRole("button", { name: "Allow cookies" }).click();
    await expect(page.getByTestId("cookie-consent")).toHaveCount(0);
    await expect.poll(() => cookieValue(page, "familysocial.consent")).toBe("accepted");

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("Language").selectOption("fr");
    await expect(page.getByRole("heading", { name: "Réglages" })).toBeVisible();
    await page.getByLabel("Thème de couleur").selectOption("ocean");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "ocean");
    await expect.poll(() => cookieValue(page, "familysocial.settings")).toBe("fr|ocean");

    await page.reload();
    await expect(page.getByTestId("cookie-consent")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "ocean");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await page.getByRole("button", { name: "Réglages" }).click();
    await expect(page.getByLabel("Langue")).toHaveValue("fr");
    await expect(page.getByLabel("Thème de couleur")).toHaveValue("ocean");
  });

  test("declining cookies keeps the session usable without a settings cookie", async ({
    page,
  }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Decline" }).click();
    await expect(page.getByTestId("cookie-consent")).toHaveCount(0);
    await expect.poll(() => cookieValue(page, "familysocial.consent")).toBe("declined");
    await expect.poll(() => cookieValue(page, "familysocial.settings")).toBeNull();

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("Color theme").selectOption("night");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await expect.poll(() => cookieValue(page, "familysocial.settings")).toBeNull();

    await page.reload();
    await expect(page.getByTestId("cookie-consent")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "default");
  });

  test("home, sidebar, and settings gears omit the removed labels", async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Allow cookies" }).click();

    await expect(page.getByText("Private family circle")).toHaveCount(0);
    await expect(page.getByText("CERCLE FAMILIAL PRIVÉ")).toHaveCount(0);
    await expect(
      page.getByText("Home shows every Moments group you belong to. Groups come from the group host."),
    ).toHaveCount(0);
    await expect(
      page.getByText("Home is a combined view, not a group. Choose a Moments group to share a moment."),
    ).toHaveCount(0);
    await expect(page.getByText("Home feed moment")).toBeVisible();

    await page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /The Family/ }).click();
    const groupSettings = page.getByTestId("moments-group-settings");
    await expect(groupSettings.locator("svg.settings-gear")).toBeVisible();
    await expect(groupSettings).not.toHaveText("⚙");

    await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
    const conversationSettings = page.getByTestId("conversation-settings");
    await expect(conversationSettings.locator("svg.settings-gear")).toBeVisible();
    await expect(conversationSettings).not.toHaveText("⚙");
  });

  test("phone login, home, cookies, and gear stay usable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
    await expect(page.getByText("Private family circle")).toHaveCount(0);
    await expect(page.getByText(/127\.0\.0\.1:3000/)).toHaveCount(0);
    await expect(page.getByTestId("cookie-consent")).toBeVisible();
    await page.getByRole("button", { name: "Allow cookies" }).click();
    await expect(page.getByTestId("cookie-consent")).toHaveCount(0);

    await mockSignedIn(page);
    await page.reload();
    await expect(page.getByTestId("moments-feed")).toBeVisible();
    await expect(
      page.getByText("Home is a combined view, not a group. Choose a Moments group to share a moment."),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Groups" }).click();
    await expect(
      page.getByText("Home shows every Moments group you belong to. Groups come from the group host."),
    ).toHaveCount(0);
    await expect(
      page.getByText("Accueil affiche chaque groupe Moments dont vous faites partie. Les groupes viennent de l'hôte de groupes."),
    ).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Menu and groups" }).getByRole("button", { name: /Home/ })).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("Color theme").selectOption("night");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");

    await page.getByRole("button", { name: "Messages" }).click();
    await page.getByTestId("chat-list").getByRole("button", { name: /Priya/ }).click();
    await expect(page.getByTestId("conversation-settings").locator("svg.settings-gear")).toBeVisible();
  });
});
