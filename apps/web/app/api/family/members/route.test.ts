import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/interactions", () => ({
  listGroupMembersForViewer: vi.fn(),
  removeMemberFromGroup: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { listGroupMembersForViewer, removeMemberFromGroup } from "@/lib/family/interactions";
import { GET, POST } from "./route";

describe("/api/family/members", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a group DID", async () => {
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/members"));
    expect(response.status).toBe(400);
  });

  it("returns members for a group", async () => {
    vi.mocked(listGroupMembersForViewer).mockResolvedValue({
      members: [{ did: "did:plc:me", handle: "me.bsky.social", isAdmin: true }],
      viewerCanInvite: true,
      viewerIsAdmin: true,
      viewerDid: "did:plc:me",
    });
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/members?group=did:plc:family"),
    );
    expect(response.status).toBe(200);
  });

  it("returns an error when members cannot load", async () => {
    vi.mocked(listGroupMembersForViewer).mockRejectedValue(new Error("nope"));
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/members?group=did:plc:family"),
    );
    expect(response.status).toBe(500);
  });

  it("requires a group DID to remove someone", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/members", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ member: "did:plc:them" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("requires a member DID to remove someone", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/members", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("removes a member", async () => {
    vi.mocked(removeMemberFromGroup).mockResolvedValue();
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/members", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family", member: "did:plc:them" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(removeMemberFromGroup).toHaveBeenCalled();
  });

  it("returns an error when removal fails", async () => {
    vi.mocked(removeMemberFromGroup).mockRejectedValue(
      new Error("The group host could not remove that member."),
    );
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/members", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family", member: "did:plc:them" }),
      }),
    );
    expect(response.status).toBe(500);
  });
});
