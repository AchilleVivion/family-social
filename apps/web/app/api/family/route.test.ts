import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return {
    ...actual,
    requireMemberSession: vi.fn(),
  };
});
vi.mock("@/lib/family/bootstrap", () => ({
  loadBootstrap: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { loadBootstrap } from "@/lib/family/bootstrap";
import { GET } from "./route";
import { AuthRequiredError } from "@/lib/atproto/session";

describe("GET /api/family", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns bootstrap data for a signed-in member", async () => {
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:abc" } as never);
    vi.mocked(loadBootstrap).mockResolvedValue({
      groups: [],
      conversations: [],
      invites: [],
      contactRequests: [],
      canCreateGroup: false,
      inviteCodeRequired: true,
      blockers: [],
    });
    const response = await GET(new Request("http://127.0.0.1:3000/api/family"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ groups: [] });
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(requireMemberSession).mockRejectedValue(new AuthRequiredError());
    const response = await GET(new Request("http://127.0.0.1:3000/api/family"));
    expect(response.status).toBe(401);
  });
});
