import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/oauth", () => ({
  getSignedInProfile: vi.fn(),
}));

import { getSignedInProfile } from "@/lib/atproto/oauth";
import { GET } from "./route";

describe("GET /api/auth/session", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns signed out when there is no session", async () => {
    vi.mocked(getSignedInProfile).mockResolvedValue(null);
    const response = await GET();
    await expect(response.json()).resolves.toEqual({ signedIn: false });
  });

  it("returns the signed-in handle", async () => {
    vi.mocked(getSignedInProfile).mockResolvedValue({
      did: "did:plc:abc",
      handle: "alice.bsky.social",
    });
    const response = await GET();
    await expect(response.json()).resolves.toEqual({
      signedIn: true,
      did: "did:plc:abc",
      handle: "alice.bsky.social",
    });
  });

  it("returns signed out when session lookup throws", async () => {
    vi.mocked(getSignedInProfile).mockRejectedValue(new Error("AUTH_SECRET"));
    const response = await GET();
    await expect(response.json()).resolves.toEqual({ signedIn: false });
  });
});
