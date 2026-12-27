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
vi.mock("@/lib/family/conversations", () => ({
  removeGroupAsAdmin: vi.fn(),
}));
vi.mock("@/lib/family/interactions", () => ({
  leaveGroupAsMember: vi.fn(),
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
import { removeGroupAsAdmin } from "@/lib/family/conversations";
import { createFamilyGroup } from "@/lib/family/groups";
import { leaveGroupAsMember } from "@/lib/family/interactions";
import { DELETE, POST } from "./route";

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

describe("DELETE /api/family/groups", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a group DID", async () => {
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/groups", { method: "DELETE" }),
    );
    expect(response.status).toBe(400);
  });

  it("removes a group for an administrator", async () => {
    vi.mocked(removeGroupAsAdmin).mockResolvedValue();
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/groups?group=did:plc:family", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(200);
    expect(removeGroupAsAdmin).toHaveBeenCalled();
  });

  it("returns an error when removal fails", async () => {
    vi.mocked(removeGroupAsAdmin).mockRejectedValue(new Error("host refused"));
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/groups?group=did:plc:family", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(500);
  });

  it("lets a member leave a group", async () => {
    vi.mocked(leaveGroupAsMember).mockResolvedValue();
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/groups?group=did:plc:family&leave=1", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(200);
    expect(leaveGroupAsMember).toHaveBeenCalledWith({ did: "did:plc:me" }, "did:plc:family");
    expect(removeGroupAsAdmin).not.toHaveBeenCalled();
  });
});
