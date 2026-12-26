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

  it("requires a name", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "displayName is required" });
  });

  it("creates a group without a client address", async () => {
    vi.mocked(createFamilyGroup).mockResolvedValue({
      group: {
        did: "did:plc:abc",
        handle: "fs-aaaaaaaaaaaaaaaa.example",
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
          kind: "famileo",
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(createFamilyGroup).toHaveBeenCalledWith(
      { did: "did:plc:me" },
      expect.objectContaining({
        displayName: "Cousins",
        kind: "famileo",
      }),
    );
    expect(vi.mocked(createFamilyGroup).mock.calls[0]?.[1]).not.toHaveProperty("address");
  });

  it("returns an error when create fails", async () => {
    vi.mocked(createFamilyGroup).mockRejectedValue(new Error("founders only"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Cousins",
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
          kind: "famileo",
        }),
      }),
    );
    expect(response.status).toBe(200);
  });
});
