import { expect, test } from "@playwright/test";

test.describe("login create account", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("shows create account beside handle sign-in", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    await expect(page.getByRole("button", { name: "Sign in with Atmosphere" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create an account" })).toBeVisible();
    await expect(page.getByLabel("Handle")).toBeVisible();
    await expect(
      page.getByText(
        "Create a Bluesky account on the public PDS. A family admin still has to invite the new handle. A new account is not in the family yet.",
      ),
    ).toBeVisible();
  });

  test("create account starts OAuth without completing Bluesky registration", async ({
    page,
  }) => {
    await page.route("**/api/auth/login", async (route) => {
      const body = route.request().postDataJSON() as { createAccount?: boolean };
      expect(body).toEqual({ createAccount: true });
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          authorizeUrl: "https://bsky.social/oauth/authorize?family-social=create",
        }),
      });
    });
    await page.route("https://bsky.social/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body>Bluesky registration</body></html>",
      });
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Create an account" }).click();
    await expect(page.getByRole("button", { name: "Starting account creation…" })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Starting account creation…");
    await page.waitForURL("https://bsky.social/oauth/authorize?family-social=create");
  });

  test("handle sign-in still starts OAuth", async ({ page }) => {
    await page.route("**/api/auth/login", async (route) => {
      const body = route.request().postDataJSON() as { handle?: string };
      expect(body).toEqual({ handle: "alice.bsky.social" });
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

    await page.goto("/");
    await page.getByLabel("Handle").fill("alice.bsky.social");
    await page.getByRole("button", { name: "Sign in with Atmosphere" }).click();
    await expect(page.getByRole("button", { name: "Continuing…" })).toBeVisible();
    await page.waitForURL("https://bsky.social/oauth/authorize?family-social=signin");
  });
});
