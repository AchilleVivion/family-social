import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./contacts", () => ({
  requestPendingContact: vi.fn(),
  inviterFromContactInvite: vi.fn(),
}));
vi.mock("./contact-state", () => ({
  saveContactRelation: vi.fn(),
}));
vi.mock("@/lib/atproto/identity", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/identity")>(
    "@/lib/atproto/identity",
  );
  return { ...actual, resolveDidForHandle: vi.fn() };
});
vi.mock("./host", () => ({
  resolveHostHandle: vi.fn(),
  requireGroupHostUrl: vi.fn(() => "https://family-social-group-host.fly.dev"),
}));
vi.mock("./groups", () => ({
  createMemberSpaceRecord: vi.fn(),
  declineInvite: vi.fn(),
  deleteMemberSpaceRecord: vi.fn(),
  ejectGroupMember: vi.fn(),
  ensureGroupSpaces: vi.fn(),
  inviteToGroup: vi.fn(),
  leaveGroup: vi.fn(),
  listActorInvites: vi.fn(),
  listMembers: vi.fn(),
  loadFamilyGroup: vi.fn(),
  loadMembershipGroups: vi.fn(),
  putMemberSpaceRecord: vi.fn(),
  requestJoinGroup: vi.fn(),
  requireMembership: vi.fn(),
}));

import { resolveDidForHandle } from "@/lib/atproto/identity";
import { requestPendingContact } from "./contacts";
import { requestContactByHandle } from "./interactions";

const session = { did: "did:plc:me" } as never;

describe("requestContactByHandle", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(resolveDidForHandle).mockResolvedValue("did:plc:them");
  });

  it("leaves a contact invite pending until the other person accepts", async () => {
    vi.mocked(requestPendingContact).mockResolvedValue({
      did: "did:plc:them",
      pending: true,
      blockers: ["The other person is not in this chat yet."],
    });
    await expect(requestContactByHandle(session, "them.bsky.social")).resolves.toEqual({
      did: "did:plc:them",
      pending: true,
      blockers: ["The other person is not in this chat yet."],
    });
  });

  it("surfaces a failed contact request", async () => {
    vi.mocked(requestPendingContact).mockResolvedValue({
      did: "",
      pending: false,
      blockers: ["Could not open a messenger Space for this contact."],
    });
    await expect(requestContactByHandle(session, "them.bsky.social")).rejects.toThrow(
      /Could not open/,
    );
  });

  it("surfaces founder blockers", async () => {
    vi.mocked(requestPendingContact).mockResolvedValue({
      did: "did:plc:them",
      pending: true,
      blockers: ["Starting a contact chat needs a founder account or a redeemed invite code on the group host."],
    });
    await expect(requestContactByHandle(session, "them.bsky.social")).rejects.toThrow(
      /founder/,
    );
  });
});
