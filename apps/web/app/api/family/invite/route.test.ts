import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/interactions", () => ({
  acceptGroupInvite: vi.fn(),
  declineGroupInvite: vi.fn(),
  inviteMemberToGroup: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import {
  acceptGroupInvite,
  declineGroupInvite,
  inviteMemberToGroup,
} from "@/lib/family/interactions";
import { POST } from "./route";

describe("/api/family/invite", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a group", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("requires a handle unless accepting", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("invites a member", async () => {
    vi.mocked(inviteMemberToGroup).mockResolvedValue(undefined);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family", handle: "priya.bsky.social" }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("accepts an invite", async () => {
    vi.mocked(acceptGroupInvite).mockResolvedValue(undefined);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family", accept: true }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("declines an invite", async () => {
    vi.mocked(declineGroupInvite).mockResolvedValue(undefined);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family", decline: true }),
      }),
    );
    expect(response.status).toBe(200);
    expect(declineGroupInvite).toHaveBeenCalled();
  });

  it("returns an error when invite fails", async () => {
    vi.mocked(inviteMemberToGroup).mockRejectedValue(new Error("denied"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ group: "did:plc:family", handle: "priya.bsky.social" }),
      }),
    );
    expect(response.status).toBe(500);
  });
});
