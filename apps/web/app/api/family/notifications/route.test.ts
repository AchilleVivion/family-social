import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/notifications", () => ({
  loadNotifications: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { loadNotifications } from "@/lib/family/notifications";
import { GET } from "./route";

describe("GET /api/family/notifications", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("returns notices for a signed-in member", async () => {
    vi.mocked(loadNotifications).mockResolvedValue({
      invites: [],
      contactRequests: [],
      notices: [],
      blockers: [],
    });
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/notifications"));
    expect(response.status).toBe(200);
  });

  it("returns an error when notices cannot load", async () => {
    vi.mocked(loadNotifications).mockRejectedValue(new Error("down"));
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/notifications"));
    expect(response.status).toBe(500);
  });
});
