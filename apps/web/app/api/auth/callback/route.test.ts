import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/oauth", () => ({
  completeAtprotoOAuth: vi.fn(),
}));

import { completeAtprotoOAuth } from "@/lib/atproto/oauth";
import { GET } from "./route";

describe("GET /api/auth/callback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 400 when provider returns an error", async () => {
    const response = await GET(
      new Request("http://localhost:3000/api/auth/callback?error=access_denied"),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "access_denied",
    });
  });

  it("returns 400 when code or state is missing", async () => {
    const response = await GET(
      new Request("http://localhost:3000/api/auth/callback?code=abc"),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      todo: true,
    });
  });

  it("returns 501 when OAuth stub is not implemented", async () => {
    vi.mocked(completeAtprotoOAuth).mockResolvedValue({
      error: "ATProto OAuth callback is not implemented yet.",
    });

    const response = await GET(
      new Request(
        "http://localhost:3000/api/auth/callback?code=abc&state=xyz",
      ),
    );

    expect(response.status).toBe(501);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      todo: true,
    });
  });

  it("returns session when callback succeeds", async () => {
    vi.mocked(completeAtprotoOAuth).mockResolvedValue({
      did: "did:plc:example",
      handle: "alice.test",
    });

    const response = await GET(
      new Request(
        "http://localhost:3000/api/auth/callback?code=abc&state=xyz",
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      did: "did:plc:example",
      handle: "alice.test",
    });
  });
});
