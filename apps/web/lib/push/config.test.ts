import { afterEach, describe, expect, it } from "vitest";
import { getVapidConfig, getVapidPublicKey, pushIsConfigured } from "./config";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("push config", () => {
  it("reports missing keys as unconfigured", () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getVapidPublicKey()).toBeNull();
    expect(getVapidConfig()).toBeNull();
    expect(pushIsConfigured()).toBe(false);
  });

  it("reads VAPID keys and a subject from the environment", () => {
    process.env.VAPID_PUBLIC_KEY = "public";
    process.env.VAPID_PRIVATE_KEY = "private";
    process.env.VAPID_SUBJECT = "mailto:family@example.com";
    expect(getVapidConfig()).toEqual({
      publicKey: "public",
      privateKey: "private",
      subject: "mailto:family@example.com",
    });
    expect(pushIsConfigured()).toBe(true);
  });

  it("falls back to the public app URL as the VAPID subject", () => {
    process.env.VAPID_PUBLIC_KEY = "public";
    process.env.VAPID_PRIVATE_KEY = "private";
    delete process.env.VAPID_SUBJECT;
    process.env.NEXT_PUBLIC_APP_URL = "https://family.example";
    expect(getVapidConfig()?.subject).toBe("https://family.example");
  });

  it("reads the public key fallback and requires a subject", () => {
    delete process.env.VAPID_PUBLIC_KEY;
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "public-fallback";
    process.env.VAPID_PRIVATE_KEY = "private";
    delete process.env.VAPID_SUBJECT;
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getVapidPublicKey()).toBe("public-fallback");
    expect(getVapidConfig()).toBeNull();
  });
});
