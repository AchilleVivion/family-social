import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/oauth", () => ({
  beginAtprotoOAuth: vi.fn(),
}));

import { beginAtprotoOAuth } from "@/lib/atproto/oauth";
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

  it("returns 501 when OAuth stub is not wired", async () => {
    vi.mocked(beginAtprotoOAuth).mockResolvedValue({
      error: "ATProto OAuth is not wired yet.",
    });

    const response = await POST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: "alice.test" }),
      }),
    );

    expect(response.status).toBe(501);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      todo: true,
    });
    expect(beginAtprotoOAuth).toHaveBeenCalledWith(
      expect.objectContaining({ handleOrDid: "alice.test" }),
    );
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
