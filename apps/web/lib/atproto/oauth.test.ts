import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", () => ({
  getOAuthClient: vi.fn(),
  readSavedSession: vi.fn(),
  writeSavedSession: vi.fn(),
  clearOAuthCookies: vi.fn(),
}));

vi.mock("./identity", () => ({
  resolveHandleForDid: vi.fn(),
}));

vi.mock("./pds-metadata", () => ({
  BSKY_PDS_URL: "https://bsky.social",
  pdsAdvertisesCreatePrompt: vi.fn(),
}));

import { getOAuthClient, readSavedSession, writeSavedSession } from "./client";
import { resolveHandleForDid } from "./identity";
import { pdsAdvertisesCreatePrompt } from "./pds-metadata";
import {
  beginAtprotoCreateAccountOAuth,
  beginAtprotoOAuth,
  beginGroupOAuth,
  completeAtprotoOAuth,
  getSignedInProfile,
  signOutAtproto,
} from "./oauth";
import { clearOAuthCookies } from "./client";

describe("ATProto OAuth", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rejects an invalid handle before talking to a PDS", async () => {
    const result = await beginAtprotoOAuth({
      handleOrDid: "not a handle",
      redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      state: "test-state",
    });
    expect(result).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("valid Atmosphere"),
      }),
    );
    expect(getOAuthClient).not.toHaveBeenCalled();
  });

  it("returns the client error when authorize fails", async () => {
    vi.mocked(getOAuthClient).mockRejectedValue(new Error("PDS unavailable"));
    const result = await beginAtprotoOAuth({
      handleOrDid: "alice.bsky.social",
      redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      state: "test-state",
    });
    expect(result).toEqual({ error: "PDS unavailable" });
  });

  it("returns the PDS authorize URL", async () => {
    const authorize = vi.fn().mockResolvedValue(new URL("https://bsky.social/oauth/authorize"));
    vi.mocked(getOAuthClient).mockResolvedValue({
      authorize,
    } as never);

    const result = await beginAtprotoOAuth({
      handleOrDid: "alice.bsky.social",
      redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      state: "test-state",
    });
    expect(result).toEqual({
      authorizeUrl: "https://bsky.social/oauth/authorize",
    });
    expect(authorize).toHaveBeenCalledWith(
      "alice.bsky.social",
      expect.objectContaining({ state: "test-state" }),
    );
    expect(authorize.mock.calls[0]?.[1]).not.toHaveProperty("prompt");
    expect(pdsAdvertisesCreatePrompt).not.toHaveBeenCalled();
  });

  it("starts account creation at the Bluesky PDS URL", async () => {
    const authorize = vi
      .fn()
      .mockResolvedValue(new URL("https://bsky.social/oauth/authorize"));
    vi.mocked(getOAuthClient).mockResolvedValue({ authorize } as never);
    vi.mocked(pdsAdvertisesCreatePrompt).mockResolvedValue(true);

    const result = await beginAtprotoCreateAccountOAuth({
      redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      state: "create-state",
    });
    expect(result).toEqual({
      authorizeUrl: "https://bsky.social/oauth/authorize",
    });
    expect(pdsAdvertisesCreatePrompt).toHaveBeenCalledWith("https://bsky.social");
    expect(authorize).toHaveBeenCalledWith(
      "https://bsky.social",
      expect.objectContaining({
        state: "create-state",
        prompt: "create",
      }),
    );
  });

  it("omits prompt=create when the PDS does not advertise it", async () => {
    const authorize = vi
      .fn()
      .mockResolvedValue(new URL("https://bsky.social/oauth/authorize"));
    vi.mocked(getOAuthClient).mockResolvedValue({ authorize } as never);
    vi.mocked(pdsAdvertisesCreatePrompt).mockResolvedValue(false);

    await beginAtprotoCreateAccountOAuth({
      redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      state: "create-state",
    });
    expect(authorize.mock.calls[0]?.[0]).toBe("https://bsky.social");
    expect(authorize.mock.calls[0]?.[1]).not.toHaveProperty("prompt");
  });

  it("returns the client error when account-creation authorize fails", async () => {
    vi.mocked(getOAuthClient).mockRejectedValue(new Error("PDS unavailable"));
    await expect(
      beginAtprotoCreateAccountOAuth({
        redirectUri: "http://127.0.0.1:3000/api/auth/callback",
        state: "create-state",
      }),
    ).resolves.toEqual({ error: "PDS unavailable" });
  });

  it("returns a generic error when account-creation authorize throws a non-error", async () => {
    vi.mocked(getOAuthClient).mockRejectedValue("nope");
    await expect(
      beginAtprotoCreateAccountOAuth({
        redirectUri: "http://localhost:3000/api/auth/callback",
        state: "create-state",
      }),
    ).resolves.toEqual({
      error: "Could not start ATProto account creation.",
    });
  });

  it("returns a generic error when authorize throws a non-error", async () => {
    vi.mocked(getOAuthClient).mockRejectedValue("nope");
    const result = await beginAtprotoOAuth({
      handleOrDid: "alice.bsky.social",
      redirectUri: "http://localhost:3000/api/auth/callback",
      state: "test-state",
    });
    expect(result).toEqual({
      error: "Could not start ATProto OAuth for that handle.",
    });
  });

  it("stores the resolved handle after callback", async () => {
    vi.mocked(getOAuthClient).mockResolvedValue({
      callback: vi.fn().mockResolvedValue({
        session: { did: "did:plc:abc" },
      }),
    } as never);
    vi.mocked(resolveHandleForDid).mockResolvedValue("alice.bsky.social");
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "did:plc:abc",
      oauth: {} as never,
    });

    const result = await completeAtprotoOAuth({
      params: new URLSearchParams("code=abc&state=xyz"),
      origin: "http://127.0.0.1:3000",
    });
    expect(result).toEqual({ did: "did:plc:abc", handle: "alice.bsky.social" });
    expect(writeSavedSession).toHaveBeenCalledWith(
      expect.objectContaining({ handle: "alice.bsky.social" }),
    );
  });

  it("falls back to the DID when the handle cannot be resolved", async () => {
    vi.mocked(getOAuthClient).mockResolvedValue({
      callback: vi.fn().mockResolvedValue({
        session: { did: "did:plc:abc" },
      }),
    } as never);
    vi.mocked(resolveHandleForDid).mockResolvedValue(null);
    vi.mocked(readSavedSession).mockResolvedValue(null);

    const result = await completeAtprotoOAuth({
      params: new URLSearchParams("code=abc&state=xyz"),
      origin: "http://127.0.0.1:3000",
    });
    expect(result).toEqual({ did: "did:plc:abc", handle: "did:plc:abc" });
  });

  it("returns an error when the callback exchange fails", async () => {
    vi.mocked(getOAuthClient).mockResolvedValue({
      callback: vi.fn().mockRejectedValue(new Error("bad state")),
    } as never);
    await expect(
      completeAtprotoOAuth({
        params: new URLSearchParams("code=abc&state=xyz"),
        origin: "http://127.0.0.1:3000",
      }),
    ).resolves.toEqual({ error: "bad state" });

    vi.mocked(getOAuthClient).mockResolvedValue({
      callback: vi.fn().mockRejectedValue("nope"),
    } as never);
    await expect(
      completeAtprotoOAuth({
        params: new URLSearchParams("code=abc&state=xyz"),
        origin: "http://127.0.0.1:3000",
      }),
    ).resolves.toEqual({ error: "ATProto OAuth callback failed." });
  });

  it("reads the signed-in profile from the session cookie", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: {} as never,
    });
    await expect(getSignedInProfile()).resolves.toEqual({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
    });
  });

  it("treats an incomplete session cookie as signed out", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "",
      oauth: {} as never,
    });
    await expect(getSignedInProfile()).resolves.toBeNull();
  });

  it("revokes the PDS session on sign out", async () => {
    const revoke = vi.fn().mockResolvedValue(undefined);
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: {} as never,
    });
    vi.mocked(getOAuthClient).mockResolvedValue({ revoke } as never);
    process.env.NEXT_PUBLIC_APP_URL = "https://family-social.vercel.app";
    await signOutAtproto();
    expect(revoke).toHaveBeenCalledWith("did:plc:abc");
    expect(clearOAuthCookies).toHaveBeenCalled();
  });

  it("still clears cookies when revoke fails", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: {} as never,
    });
    vi.mocked(getOAuthClient).mockRejectedValue(new Error("revoke failed"));
    delete process.env.NEXT_PUBLIC_APP_URL;
    await signOutAtproto();
    expect(clearOAuthCookies).toHaveBeenCalled();
  });

  it("clears cookies on sign out", async () => {
    vi.mocked(readSavedSession).mockResolvedValue(null);
    await signOutAtproto();
    expect(clearOAuthCookies).toHaveBeenCalled();
  });

  it("leaves group OAuth unwired", async () => {
    const result = await beginGroupOAuth({
      groupHostUrl: "https://groups.example.com",
      memberDid: "did:plc:example",
    });
    expect(result).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("not wired"),
      }),
    );
  });

  it("mentions the group host env vars when no host URL is set", async () => {
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL;
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV;
    const result = await beginGroupOAuth({
      groupHostUrl: "",
      memberDid: "did:plc:example",
    });
    expect(result).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("NEXT_PUBLIC_GROUP_HOST_URL_DEV"),
      }),
    );
  });
});
