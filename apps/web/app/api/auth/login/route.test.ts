import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/oauth", () => ({
  beginAtprotoOAuth: vi.fn(),
  beginAtprotoCreateAccountOAuth: vi.fn(),
}));

import {
  beginAtprotoCreateAccountOAuth,
  beginAtprotoOAuth,
} from "@/lib/atproto/oauth";
import { POST } from "./route";

describe("POST /api/auth/login", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 400 when body is not JSON", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: "not-json",
      }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Expected JSON body with handle",
    });
  });

  it("returns 400 when handle is missing", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "handle is required",
    });
  });

  it("returns 400 when OAuth cannot start", async () => {
    vi.mocked(beginAtprotoOAuth).mockResolvedValue({
      error: "Enter a valid Atmosphere or Bluesky handle.",
    });

    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: "alice.test" }),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
    });
    expect(beginAtprotoOAuth).toHaveBeenCalledWith(
      expect.objectContaining({ handleOrDid: "alice.test" }),
    );
    expect(beginAtprotoCreateAccountOAuth).not.toHaveBeenCalled();
  });

  it("starts Bluesky account creation without a handle", async () => {
    vi.mocked(beginAtprotoCreateAccountOAuth).mockResolvedValue({
      authorizeUrl: "https://bsky.social/oauth/authorize",
    });

    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ createAccount: true }),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      authorizeUrl: "https://bsky.social/oauth/authorize",
    });
    expect(beginAtprotoCreateAccountOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        redirectUri: "http://127.0.0.1:3000/api/auth/callback",
      }),
    );
    expect(beginAtprotoOAuth).not.toHaveBeenCalled();
  });

  it("returns 400 when account creation cannot start", async () => {
    vi.mocked(beginAtprotoCreateAccountOAuth).mockResolvedValue({
      error: "Could not start ATProto account creation.",
    });

    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ createAccount: true }),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: "Could not start ATProto account creation.",
    });
  });

  it("returns authorizeUrl when OAuth begins", async () => {
    vi.mocked(beginAtprotoOAuth).mockResolvedValue({
      authorizeUrl: "https://pds.example/oauth/authorize",
    });

    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: " alice.test " }),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      authorizeUrl: "https://pds.example/oauth/authorize",
    });
  });
});
