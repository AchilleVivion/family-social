import { afterEach, describe, expect, it } from "vitest";
import {
  buildClientMetadata,
  clearOAuthCookies,
  getClientJwks,
  getOAuthClient,
  readSavedSession,
  writeSavedSession,
} from "./client";
import type { CookieJar } from "./cookies";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("buildClientMetadata", () => {
  it("uses loopback metadata for local sign-in", () => {
    const metadata = buildClientMetadata("http://127.0.0.1:3000");
    expect(metadata.client_id).toContain("http://localhost");
    expect(metadata.redirect_uris).toEqual([
      "http://127.0.0.1:3000/api/auth/callback",
    ]);
  });

  it("publishes hosted metadata for Vercel origins", () => {
    delete process.env.ATPROTO_PRIVATE_KEY;
    const metadata = buildClientMetadata("https://family-social.vercel.app");
    expect(metadata.client_id).toBe(
      "https://family-social.vercel.app/oauth-client-metadata.json",
    );
    expect(metadata.redirect_uris).toEqual([
      "https://family-social.vercel.app/api/auth/callback",
    ]);
    expect(metadata.token_endpoint_auth_method).toBe("none");
  });

  it("uses a confidential client when a private key is set", () => {
    process.env.ATPROTO_PRIVATE_KEY = '{"kty":"EC"}';
    const metadata = buildClientMetadata("https://family-social.vercel.app");
    expect(metadata.token_endpoint_auth_method).toBe("private_key_jwt");
    expect(metadata.jwks_uri).toBe(
      "https://family-social.vercel.app/.well-known/jwks.json",
    );
  });
});

function memoryJar(): CookieJar {
  const data = new Map<string, string>();
  return {
    get(name) {
      return data.get(name);
    },
    set(name, value) {
      data.set(name, value);
    },
    delete(name) {
      data.delete(name);
    },
  };
}

describe("cookie session helpers", () => {
  it("round-trips and clears a saved session", async () => {
    process.env.AUTH_SECRET = "test-secret";
    const jar = memoryJar();
    await writeSavedSession(
      {
        did: "did:plc:abc",
        handle: "alice.bsky.social",
        oauth: { tokenSet: {}, dpopJwk: {} } as never,
      },
      jar,
    );
    await expect(readSavedSession(jar)).resolves.toMatchObject({
      handle: "alice.bsky.social",
    });
    await clearOAuthCookies(jar);
    await expect(readSavedSession(jar)).resolves.toBeNull();
  });

  it("constructs an OAuth client for loopback", async () => {
    const client = await getOAuthClient("http://127.0.0.1:3000");
    expect(client.clientMetadata.scope).toBe("atproto");
    await expect(getClientJwks()).resolves.toEqual({ keys: [] });
  });
});
