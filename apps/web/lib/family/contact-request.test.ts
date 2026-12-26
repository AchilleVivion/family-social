import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./contacts", () => ({
  ensureContactChat: vi.fn(),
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
  deleteMemberSpaceRecord: vi.fn(),
  ejectGroupMember: vi.fn(),
  ensureGroupSpaces: vi.fn(),
  inviteToGroup: vi.fn(),
  listActorInvites: vi.fn(),
  listMembers: vi.fn(),
  loadFamilyGroup: vi.fn(),
  loadMembershipGroups: vi.fn(),
  putMemberSpaceRecord: vi.fn(),
  requestJoinGroup: vi.fn(),
  requireMembership: vi.fn(),
}));

import { resolveDidForHandle } from "@/lib/atproto/identity";
import { ensureContactChat } from "./contacts";
import { requestContactByHandle } from "./interactions";

const session = { did: "did:plc:me" } as never;

describe("requestContactByHandle", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(resolveDidForHandle).mockResolvedValue("did:plc:them");
  });

  it("opens a contact chat for the resolved handle", async () => {
    vi.mocked(ensureContactChat).mockResolvedValue({
      group: {
        did: "did:plc:chat",
        handle: "dm-abcd.example",
        name: "Chat with them",
        description: "FamilySocial contact chat",
        memberCount: 1,
        kind: "messenger-only",
        momentsSpace: null,
        messengerSpace: null,
      },
      blockers: [],
    });
    await expect(requestContactByHandle(session, "them.bsky.social")).resolves.toEqual({
      did: "did:plc:them",
      blockers: [],
    });
  });

  it("surfaces contact chat blockers", async () => {
    vi.mocked(ensureContactChat).mockResolvedValue({
      group: null,
      blockers: ["The other person needs to invite you."],
    });
    await expect(requestContactByHandle(session, "them.bsky.social")).rejects.toThrow(
      /invite you/,
    );
  });
});
