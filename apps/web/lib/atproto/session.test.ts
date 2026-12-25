import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", () => ({
  getOAuthClient: vi.fn(),
  readSavedSession: vi.fn(),
}));

import { ATPROTO_SCOPE } from "@/lib/config";
import { getOAuthClient, readSavedSession } from "./client";
import {
  getServiceAuthToken,
  pdsJson,
  requireMemberSession,
  restoreMemberSession,
} from "./session";

describe("member session", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns null when signed out", async () => {
    vi.mocked(readSavedSession).mockResolvedValue(null);
    await expect(restoreMemberSession("http://127.0.0.1:3000")).resolves.toBeNull();
  });

  it("restores a session with Space scopes", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: { dpopJwk: { kty: "EC" } } as never,
    });
    vi.mocked(getOAuthClient).mockResolvedValue({
      restore: vi.fn().mockResolvedValue({
        getTokenInfo: vi.fn().mockResolvedValue({
          scope: ATPROTO_SCOPE,
        }),
        fetchHandler: vi.fn(),
      }),
    } as never);

    await expect(
      requireMemberSession(new Request("http://127.0.0.1:3000/api/family")),
    ).resolves.toMatchObject({ did: "did:plc:abc" });
  });

  it("rejects sessions that only have the transitional scopes", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: { dpopJwk: { kty: "EC" } } as never,
    });
    vi.mocked(getOAuthClient).mockResolvedValue({
      restore: vi.fn().mockResolvedValue({
        getTokenInfo: vi.fn().mockResolvedValue({
          scope: "atproto transition:generic",
        }),
      }),
    } as never);

    await expect(
      requireMemberSession(new Request("http://127.0.0.1:3000/api/family")),
    ).rejects.toThrow(/Sign out and sign in again/);
  });

  it("rejects sessions that only have the login scope", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: aliceHandle(),
      oauth: { dpopJwk: { kty: "EC" } } as never,
    });
    vi.mocked(getOAuthClient).mockResolvedValue({
      restore: vi.fn().mockResolvedValue({
        getTokenInfo: vi.fn().mockResolvedValue({ scope: "atproto" }),
      }),
    } as never);

    await expect(
      requireMemberSession(new Request("http://127.0.0.1:3000/api/family")),
    ).rejects.toThrow(/Sign out and sign in again/);
  });

  it("rejects a saved session without a DPoP key", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: {} as never,
    });
    vi.mocked(getOAuthClient).mockResolvedValue({
      restore: vi.fn().mockResolvedValue({
        getTokenInfo: vi.fn().mockResolvedValue({
          scope: "atproto transition:generic",
        }),
      }),
    } as never);
    await expect(restoreMemberSession("http://127.0.0.1:3000")).rejects.toThrow(
      /DPoP/,
    );
  });

  it("treats a missing token scope as empty", async () => {
    vi.mocked(readSavedSession).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      oauth: { dpopJwk: { kty: "EC" } } as never,
    });
    vi.mocked(getOAuthClient).mockResolvedValue({
      restore: vi.fn().mockResolvedValue({
        getTokenInfo: vi.fn().mockResolvedValue({}),
      }),
    } as never);
    await expect(restoreMemberSession("http://127.0.0.1:3000")).resolves.toMatchObject({
      scope: "",
    });
  });

  it("reads PDS JSON and service auth tokens", async () => {
    const fetchHandler = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ token: "svc" }), { status: 200 }),
      );
    const session = {
      did: "did:plc:abc",
      handle: "alice.bsky.social",
      dpopJwk: {},
      scope: "transition:generic",
      oauth: { fetchHandler },
    };
    await expect(pdsJson(session as never, "/xrpc/ping")).resolves.toEqual({
      ok: true,
    });
    await expect(
      getServiceAuthToken(session as never, "did:web:example", "org.example"),
    ).resolves.toBe("svc");
  });

  it("surfaces PDS errors and a missing service token", async () => {
    const session = {
      oauth: {
        fetchHandler: vi
          .fn()
          .mockResolvedValueOnce(
            new Response(JSON.stringify({ error: "AuthMissing" }), { status: 401 }),
          )
          .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 })),
      },
    };
    await expect(pdsJson(session as never, "/xrpc/ping")).rejects.toThrow(/AuthMissing/);
    await expect(
      getServiceAuthToken(session as never, "did:web:example", "org.example"),
    ).rejects.toThrow(/service auth token/);
  });
});

function aliceHandle() {
  return "alice.bsky.social";
}
