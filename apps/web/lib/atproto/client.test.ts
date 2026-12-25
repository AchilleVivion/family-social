import { afterEach, describe, expect, it, vi } from "vitest";
import { JoseKey } from "@atproto/oauth-client-node";

const cookieData = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      const value = cookieData.get(name);
      return value ? { name, value } : undefined;
    },
    set(name: string, value: string) {
      cookieData.set(name, value);
    },
    delete(name: string) {
      cookieData.delete(name);
    },
  }),
}));

import { ATPROTO_SCOPE } from "@/lib/config";
import {
  FallbackHandleResolver,
  buildClientMetadata,
  clearOAuthCookies,
  cookieSessionStore,
  cookieStateStore,
  getClientJwks,
  getOAuthClient,
  readSavedSession,
  writeSavedSession,
} from "./client";
import type { CookieJar } from "./cookies";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  cookieData.clear();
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
    const cached = await getOAuthClient("http://127.0.0.1:3000");
    expect(cached).toBe(client);
    expect(client.clientMetadata.scope).toBe(ATPROTO_SCOPE);
    expect(client.clientMetadata.scope).toContain("space:social.kinspaces.community");
    await expect(getClientJwks()).resolves.toEqual({ keys: [] });
  });

  it("publishes a confidential client JWKS from a private key", async () => {
    const key = await JoseKey.generate(["ES256"], "family-social");
    process.env.ATPROTO_PRIVATE_KEY = JSON.stringify(key.privateJwk);
    const jwks = await getClientJwks();
    expect(jwks.keys).toHaveLength(1);
    const client = await getOAuthClient("https://family-social-confidential.example");
    expect(client.clientMetadata.token_endpoint_auth_method).toBe("private_key_jwt");
  });
});

describe("cookie-backed OAuth stores", () => {
  it("reads and writes session state through Next cookies", async () => {
    process.env.AUTH_SECRET = "test-secret";
    await writeSavedSession({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: { tokenSet: { sub: "did:plc:abc" }, dpopJwk: {} } as never,
    });
    await expect(readSavedSession()).resolves.toMatchObject({
      handle: "alice.bsky.social",
    });

    const sessions = cookieSessionStore();
    await expect(sessions.get("did:plc:other")).resolves.toBeUndefined();
    await expect(sessions.get("did:plc:abc")).resolves.toMatchObject({
      tokenSet: { sub: "did:plc:abc" },
    });
    await sessions.set("did:plc:abc", {
      tokenSet: { sub: "did:plc:abc" },
      dpopJwk: {},
    } as never);
    await sessions.del("did:plc:other");
    await expect(readSavedSession()).resolves.toMatchObject({
      did: "did:plc:abc",
    });
    await sessions.del("did:plc:abc");
    await expect(readSavedSession()).resolves.toBeNull();
  });

  it("stores and deletes pending OAuth state", async () => {
    process.env.AUTH_SECRET = "test-secret";
    const states = cookieStateStore();
    await states.set("state-1", { dpopJwk: {}, iss: "https://bsky.social" } as never);
    await expect(states.get("state-1")).resolves.toMatchObject({
      iss: "https://bsky.social",
    });
    await states.del("state-1");
    await expect(states.get("state-1")).resolves.toBeUndefined();
    await clearOAuthCookies();
  });

  it("treats a corrupt session cookie as empty", async () => {
    process.env.AUTH_SECRET = "test-secret";
    cookieData.set("fs_oauth_session.0", "not-valid");
    await expect(readSavedSession()).resolves.toBeNull();
  });
});

describe("FallbackHandleResolver", () => {
  it("uses the primary resolver when it returns a DID", async () => {
    const resolver = new FallbackHandleResolver(
      { resolve: async () => "did:plc:primary" },
      { resolve: async () => "did:plc:fallback" },
    );
    await expect(resolver.resolve("alice.bsky.social")).resolves.toBe("did:plc:primary");
  });

  it("falls back when the primary resolver misses or throws", async () => {
    const missing = new FallbackHandleResolver(
      { resolve: async () => null },
      { resolve: async () => "did:plc:fallback" },
    );
    await expect(missing.resolve("alice.bsky.social")).resolves.toBe("did:plc:fallback");

    const throwing = new FallbackHandleResolver(
      {
        resolve: async () => {
          throw new Error("dns");
        },
      },
      { resolve: async () => "did:plc:fallback" },
    );
    await expect(throwing.resolve("alice.bsky.social")).resolves.toBe("did:plc:fallback");
  });
});
