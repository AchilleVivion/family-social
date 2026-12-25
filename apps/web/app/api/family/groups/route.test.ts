import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/groups", () => ({
  createFamilyGroup: vi.fn(),
}));
vi.mock("@/lib/family/host", async () => {
  const actual = await vi.importActual<typeof import("@/lib/family/host")>(
    "@/lib/family/host",
  );
  return {
    ...actual,
    requireGroupHostUrl: vi.fn(() => "https://family-social-group-host.fly.dev"),
  };
});

import { requireMemberSession } from "@/lib/atproto/session";
import { createFamilyGroup } from "@/lib/family/groups";
import { POST } from "./route";

describe("POST /api/family/groups", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a name and address", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("returns an error when create fails", async () => {
    vi.mocked(createFamilyGroup).mockRejectedValue(new Error("founders only"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Cousins",
          address: "cousins",
          kind: "messenger-only",
        }),
      }),
    );
    expect(response.status).toBe(500);
  });

  it("creates a group", async () => {
    vi.mocked(createFamilyGroup).mockResolvedValue({
      group: {
        did: "did:plc:abc",
        handle: "cousins.example",
        name: "Cousins",
        description: "",
        memberCount: 1,
        kind: "famileo",
        momentsSpace: null,
        messengerSpace: null,
      },
      blockers: [],
    });
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Cousins",
          address: "cousins",
          kind: "famileo",
        }),
      }),
    );
    expect(response.status).toBe(200);
  });
});
