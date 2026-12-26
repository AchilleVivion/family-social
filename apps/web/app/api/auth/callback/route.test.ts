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

  it("redirects home when the provider returns an error", async () => {
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/auth/callback?error=access_denied"),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("auth_error=access_denied");
  });

  it("redirects home when code or state is missing", async () => {
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/auth/callback?code=abc"),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("auth_error=missing_code");
  });

  it("redirects home when callback exchange fails", async () => {
    vi.mocked(completeAtprotoOAuth).mockResolvedValue({
      error: "ATProto OAuth callback failed.",
    });

    const response = await GET(
      new Request("http://127.0.0.1:3000/api/auth/callback?code=abc&state=xyz"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("auth_error=login_failed");
  });

  it("redirects home when callback succeeds", async () => {
    vi.mocked(completeAtprotoOAuth).mockResolvedValue({
      did: "did:plc:example",
      handle: "alice.test",
    });

    const response = await GET(
      new Request("http://127.0.0.1:3000/api/auth/callback?code=abc&state=xyz"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://127.0.0.1:3000/");
  });
});
