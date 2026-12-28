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
        body: "event: ready\ndata: {\"ok\":true}\n\n",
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
}

async function mockPushApis(page: Page, options?: { subscribeDelayMs?: number }) {
  await page.route("**/api/push/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ configured: true, subscribed: false }),
    });
  });
  await page.route("**/api/push/vapid", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        configured: true,
        publicKey:
          "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
      }),
    });
  });
  await page.route("**/api/push/subscribe", async (route) => {
    if (options?.subscribeDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, options.subscribeDelayMs));
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        subscribed: route.request().method() !== "DELETE",
      }),
    });
  });
}

test("manifest, icons, and home-screen tags are present", async ({ page, request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBeTruthy();
  const data = (await manifest.json()) as {
    name: string;
    display: string;
    theme_color: string;
    icons: { src: string }[];
  };
  expect(data.name).toBe("FamilySocial");
  expect(data.display).toBe("standalone");
  expect(data.theme_color).toBe("#9B4D9B");
  for (const icon of data.icons) {
    const image = await request.get(icon.src);
    expect(image.ok()).toBeTruthy();
    expect(image.headers()["content-type"]).toMatch(/image\/png/);
  }
  const apple = await request.get("/apple-touch-icon.png");
  expect(apple.ok()).toBeTruthy();
  const sw = await request.get("/sw.js");
  expect(sw.ok()).toBeTruthy();

  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest/);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
    "content",
    "yes",
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    "content",
    "FamilySocial",
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    /apple-touch-icon/,
  );
});

test("phone login still works and shows home-screen install help", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "FamilySocial" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Atmosphere" })).toBeVisible();
  await expect(page.getByTestId("phone-install")).toBeVisible();
  await expect(page.getByText(/home screen/i).first()).toBeVisible();
});

test("iPhone notifications explain Add to Home Screen", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    locale: "en-US",
    storageState: "e2e/consent-accepted.json",
  });
  const page = await context.newPage();
  await mockSignedIn(page);
  await mockPushApis(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByTestId("ios-install-help")).toBeVisible();
  await expect(page.getByTestId("ios-notifications-help")).toContainText("iOS 16.4");
  await expect(page.getByTestId("enable-notifications")).toHaveCount(0);
  await context.close();
});

test("notification control shows pending then the on state", async ({ page }) => {
  await page.addInitScript(() => {
    const subscription = {
      endpoint: "https://push.example/device-1",
      toJSON() {
        return {
          endpoint: "https://push.example/device-1",
          keys: { p256dh: "p256", auth: "auth" },
        };
      },
      unsubscribe: async () => true,
    };
    const notification = {
      permission: "default",
      requestPermission: async () => {
        notification.permission = "granted";
        return "granted";
      },
    };
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: notification,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register: async () => ({}),
        ready: Promise.resolve({
          pushManager: {
            subscribe: async () => subscription,
            getSubscription: async () => subscription,
          },
        }),
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
  });
  await mockSignedIn(page);
  await mockPushApis(page, { subscribeDelayMs: 700 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Groups" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByTestId("phone-notifications")).toBeVisible();
  await expect(page.getByTestId("enable-notifications")).toBeVisible();
  await page.getByTestId("enable-notifications").click();
  await expect(page.getByTestId("enable-notifications")).toHaveText("Turning on notifications…");
  await expect(page.getByTestId("notifications-pending")).toBeVisible();
  await expect(page.getByTestId("notifications-on")).toBeVisible();
  await expect(page.getByTestId("disable-notifications")).toBeVisible();
});
