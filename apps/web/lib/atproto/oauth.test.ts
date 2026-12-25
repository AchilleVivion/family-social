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

import { getOAuthClient, readSavedSession, writeSavedSession } from "./client";
import { resolveHandleForDid } from "./identity";
import {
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
    vi.mocked(getOAuthClient).mockResolvedValue({
      authorize: vi.fn().mockResolvedValue(new URL("https://bsky.social/oauth/authorize")),
    } as never);

    const result = await beginAtprotoOAuth({
      handleOrDid: "alice.bsky.social",
      redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      state: "test-state",
    });
    expect(result).toEqual({
      authorizeUrl: "https://bsky.social/oauth/authorize",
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
});
