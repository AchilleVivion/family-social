import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthSecret, getPrivateKeyJwk, shouldDisableSsrfProtection } from "./secret";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllEnvs();
});

describe("auth secrets", () => {
  it("reads AUTH_SECRET when set", () => {
    process.env.AUTH_SECRET = " prod-secret ";
    expect(getAuthSecret()).toBe("prod-secret");
  });

  it("requires AUTH_SECRET in production", () => {
    delete process.env.AUTH_SECRET;
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getAuthSecret()).toThrow(/AUTH_SECRET/);
  });

  it("falls back to a development secret", () => {
    delete process.env.AUTH_SECRET;
    vi.stubEnv("NODE_ENV", "test");
    expect(getAuthSecret()).toMatch(/dev-auth-secret/);
  });

  it("reads the confidential client key", () => {
    process.env.ATPROTO_PRIVATE_KEY = '{"kty":"EC"}';
    expect(getPrivateKeyJwk()).toBe('{"kty":"EC"}');
  });

  it("falls back to PRIVATE_KEY", () => {
    delete process.env.ATPROTO_PRIVATE_KEY;
    process.env.PRIVATE_KEY = '{"kty":"EC","kid":"legacy"}';
    expect(getPrivateKeyJwk()).toBe('{"kty":"EC","kid":"legacy"}');
  });

  it("disables SSRF protection outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    delete process.env.ATPROTO_DISABLE_SSRF;
    expect(shouldDisableSsrfProtection()).toBe(true);
  });

  it("keeps SSRF protection in production unless overridden", () => {
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.ATPROTO_DISABLE_SSRF;
    expect(shouldDisableSsrfProtection()).toBe(false);
    process.env.ATPROTO_DISABLE_SSRF = "1";
    expect(shouldDisableSsrfProtection()).toBe(true);
  });
});
