import { expect, test } from "@playwright/test";

test.describe("vercel analytics", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("injects the analytics script without writing a tracking cookie before consent", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("cookie-consent")).toBeVisible();

    const analyticsScript = page.locator(
      'script[src*="/_vercel/insights/script.js"], script[src*="/insights/script.js"]',
    );
    await expect(analyticsScript).toHaveCount(1);

    const cookieNames = (await page.context().cookies()).map((cookie) => cookie.name);
    expect(cookieNames.filter((name) => /vercel|analytics|_va/i.test(name))).toEqual([]);
    expect(cookieNames).not.toContain("familysocial.settings");
  });
});
