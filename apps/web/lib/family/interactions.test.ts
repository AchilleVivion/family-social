import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./host", () => ({
  hostQuery: vi.fn(),
  hostProcedure: vi.fn(),
  groupSpaceProcedure: vi.fn(),
  groupSpaceQuery: vi.fn(),
  resolveHostHandle: vi.fn(),
  requireGroupHostUrl: vi.fn(() => "https://family-social-group-host.fly.dev"),
  HostError: class HostError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

vi.mock("@/lib/atproto/identity", () => ({
  resolveHandleForDid: vi.fn(async () => "them.bsky.social"),
  resolveDidForHandle: vi.fn(),
}));

vi.mock("./direct-contacts", () => ({ listIncomingContactRequests: vi.fn(async () => []) }));
vi.mock("./contacts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./contacts")>();
  return { ...actual, syncSharedGroupContacts: vi.fn(async () => undefined) };
});

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
  getServiceAuthToken: vi.fn().mockResolvedValue("svc"),
}));

import { resolveDidForHandle } from "@/lib/atproto/identity";
import { pdsJson } from "@/lib/atproto/session";
import { listIncomingContactRequests } from "./direct-contacts";
import { groupSpaceProcedure, hostProcedure, hostQuery, resolveHostHandle } from "./host";
import {
  acceptGroupInvite,
  clearMomentReaction,
  commentOnMoment,
  inviteMemberToGroup,
  isSingleEmoji,
  listGroupMembersForViewer,
  listContactRequests,
  listPendingInvites,
  reactToMoment,
  requestContactByHandle,
  removeMemberFromGroup,
  reactionRecordKey,
  declineGroupInvite,
  leaveGroupAsMember,
} from "./interactions";

const FAMILY = "did:plc:nl5y4jupavzzoztaodxcmm5k";
const ADMIN = "did:plc:me";
const MEMBER = "did:plc:them";
const INVITEE = "did:plc:priya";

function session() {
  return {
    did: ADMIN,
    handle: "me.bsky.social",
    scope: "atproto transition:generic",
    dpopJwk: {},
    oauth: { fetchHandler: vi.fn() },
  } as never;
}

function mockGroup(opts?: { admin?: boolean; members?: string[] }) {
  vi.mocked(hostQuery).mockImplementation(async (_session, method, params) => {
    if (method === "org.atgrp.internal.getActorGroups") {
      return {
        groups: [
          {
            did: FAMILY,
            handle: "the-family.family-social-group-host.fly.dev",
            displayName: "The Family",
            memberCount: 2,
          },
        ],
      };
    }
    if (method === "org.atgrp.internal.getGroup") {
      return {
        group: {
          did: FAMILY,
          handle: "the-family.family-social-group-host.fly.dev",
          displayName: "The Family",
          description: "Everyone",
          memberCount: 2,
          viewer: {
            member: true,
            roles: opts?.admin === false ? [{ role: "member" }] : [{ role: "admin" }],
            actions: opts?.admin === false ? [] : ["invite", "group.configure"],
          },
        },
        spaces: [
          {
            uri: `at:space/${FAMILY}/social.grain.group.pool/self`,
            spaceType: "social.grain.group.pool",
          },
        ],
      };
    }
    if (method === "org.atgrp.internal.listMembers") {
      const dids = opts?.members ?? [ADMIN, MEMBER];
      return {
        members: dids.map((did) => ({
          actor: { did, handle: did === ADMIN ? "me.bsky.social" : "them.bsky.social" },
          roles: [{ role: did === ADMIN ? "admin" : "member" }],
        })),
      };
    }
    if (method === "org.atgrp.internal.getActorInvites") {
      return {
        invites: [
          {
            group: {
              did: FAMILY,
              handle: "the-family.family-social-group-host.fly.dev",
              displayName: "The Family",
            },
            message: "FamilySocial group invite",
            createdAt: "2026-12-26T10:00:00.000Z",
          },
          {
            group: {
              did: "did:plc:contact",
              handle: "dm-abcd.family-social-group-host.fly.dev",
            },
            createdAt: "2026-12-26T10:00:00.000Z",
          },
        ],
      };
    }
    if (method === "org.atgrp.internal.listSpaceRecords") {
      return { records: [] };
    }
    void params;
    return {};
  });
}

describe("moment interactions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGroup();
    vi.mocked(pdsJson).mockResolvedValue({ uri: "at:space/new", cid: "bafy" });
    vi.mocked(groupSpaceProcedure).mockResolvedValue({ uri: "invite" });
    vi.mocked(hostProcedure).mockResolvedValue({ status: "admitted" });
    vi.mocked(resolveDidForHandle).mockResolvedValue(INVITEE);
    vi.mocked(resolveHostHandle).mockResolvedValue(null);
  });

  it("marks administrators in the member list", async () => {
    const data = await listGroupMembersForViewer(session(), FAMILY);
    expect(data.viewerCanInvite).toBe(true);
    expect(data.viewerIsAdmin).toBe(true);
    expect(data.viewerDid).toBe(ADMIN);
    expect(data.members.find((member) => member.did === ADMIN)?.isAdmin).toBe(true);
    expect(data.members.find((member) => member.did === MEMBER)?.isAdmin).toBe(false);
  });

  it("lets an administrator remove another member through the members Space", async () => {
    await removeMemberFromGroup(session(), FAMILY, MEMBER);
    expect(groupSpaceProcedure).toHaveBeenCalledWith(
      expect.anything(),
      FAMILY,
      `at:space/${FAMILY}/org.atgrp.members/self`,
      "com.atproto.space.deleteRecord",
      expect.objectContaining({
        collection: "org.atgrp.membership",
        rkey: MEMBER,
        repo: FAMILY,
      }),
    );
  });

  it("refuses member removal from someone who is not an administrator", async () => {
    mockGroup({ admin: false });
    await expect(removeMemberFromGroup(session(), FAMILY, MEMBER)).rejects.toThrow(
      "Only a group administrator can remove members.",
    );
    expect(groupSpaceProcedure).not.toHaveBeenCalled();
  });

  it("does not remove the administrator themselves", async () => {
    await expect(removeMemberFromGroup(session(), FAMILY, ADMIN)).rejects.toThrow(
      "You cannot remove yourself from this group.",
    );
    expect(groupSpaceProcedure).not.toHaveBeenCalled();
  });

  it("reports when the group host cannot remove a member", async () => {
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("NotAssignable"));
    await expect(removeMemberFromGroup(session(), FAMILY, MEMBER)).rejects.toThrow(
      "The group host could not remove that member. NotAssignable",
    );
  });

  it("refuses to remove someone who is not in the group", async () => {
    await expect(removeMemberFromGroup(session(), FAMILY, "did:plc:outsider")).rejects.toThrow(
      "That person is not a member of this group.",
    );
    expect(groupSpaceProcedure).not.toHaveBeenCalled();
  });

  it("refuses the member list when the group is not in the membership list", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return { groups: [] };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: FAMILY,
            handle: "the-family.family-social-group-host.fly.dev",
            displayName: "The Family",
            description: "Everyone",
            memberCount: 2,
            viewer: { member: true, roles: [{ role: "admin" }], actions: ["invite"] },
          },
          spaces: [],
        };
      }
      return { members: [] };
    });
    await expect(listGroupMembersForViewer(session(), FAMILY)).rejects.toThrow(
      "You are not a member of that group.",
    );
  });

  it("lets an administrator invite by handle through the group inbox", async () => {
    await inviteMemberToGroup(session(), FAMILY, "priya.bsky.social");
    expect(groupSpaceProcedure).toHaveBeenCalledWith(
      expect.anything(),
      FAMILY,
      `at:space/${INVITEE}/org.atgrp.inbox/self`,
      "com.atproto.space.createRecord",
      expect.objectContaining({
        collection: "org.atgrp.invite",
        record: expect.objectContaining({ message: "FamilySocial group invite" }),
      }),
    );
  });

  it("refuses invites from a member who is not an administrator", async () => {
    mockGroup({ admin: false });
    await expect(inviteMemberToGroup(session(), FAMILY, "priya.bsky.social")).rejects.toThrow(
      /administrator/,
    );
  });

  it("lists family invites and hides contact-chat invites", async () => {
    await expect(listPendingInvites(session())).resolves.toEqual([
      expect.objectContaining({ groupDid: FAMILY, name: "The Family" }),
    ]);
  });

  it("lists contact-chat invites separately", async () => {
    vi.mocked(listIncomingContactRequests).mockResolvedValue([]);
    await expect(listContactRequests(session())).resolves.toEqual([
      expect.objectContaining({ groupDid: "did:plc:contact" }),
    ]);
  });

  it("refuses a contact request to yourself", async () => {
    vi.mocked(resolveDidForHandle).mockResolvedValue(ADMIN);
    await expect(requestContactByHandle(session(), "me.bsky.social")).rejects.toThrow(/yourself/);
  });

  it("accepts a waiting invite with requestJoin", async () => {
    await acceptGroupInvite(session(), FAMILY);
    expect(hostProcedure).toHaveBeenCalledWith(expect.anything(), "org.atgrp.requestJoin", {
      group: FAMILY,
    });
  });

  it("records an accepted contact relation after a contact invite is admitted", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorInvites") {
        return {
          invites: [
            {
              group: {
                did: "did:plc:contact",
                handle: "dm-abcd.family-social-group-host.fly.dev",
              },
              createdAt: "2026-12-26T10:00:00.000Z",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: "did:plc:contact",
            handle: "dm-abcd.family-social-group-host.fly.dev",
            displayName: "Chat with them",
            description: "FamilySocial contact chat did:plc:me did:plc:them",
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return {
          members: [
            { actor: { did: ADMIN, handle: "me.bsky.social" } },
            { actor: { did: MEMBER, handle: "them.bsky.social" } },
          ],
        };
      }
      return { groups: [] };
    });
    await acceptGroupInvite(session(), "did:plc:contact");
    expect(pdsJson).toHaveBeenCalledWith(
      expect.anything(),
      "/xrpc/com.atproto.repo.putRecord",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("refuses to leave a contact chat", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: "did:plc:contact",
              handle: "dm-abcd.family-social-group-host.fly.dev",
              displayName: "Chat with them",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: "did:plc:contact",
            handle: "dm-abcd.family-social-group-host.fly.dev",
            displayName: "Chat with them",
            description: "FamilySocial contact chat did:plc:me did:plc:them",
            viewer: { member: true, roles: [{ role: "member" }], actions: [] },
          },
          spaces: [],
        };
      }
      return { members: [] };
    });
    await expect(leaveGroupAsMember(session(), "did:plc:contact")).rejects.toThrow(/contact/);
  });

  it("writes a Grain comment into the moments Space", async () => {
    await commentOnMoment(session(), FAMILY, "at:space/photo", "Looks delicious");
    expect(pdsJson).toHaveBeenCalledWith(
      expect.anything(),
      "/xrpc/com.atproto.space.createRecord",
      expect.objectContaining({
        body: expect.stringContaining("social.grain.comment"),
      }),
    );
  });

  it("stores one emoji reaction per member and moment", async () => {
    expect(isSingleEmoji("❤️")).toBe(true);
    expect(isSingleEmoji("hi")).toBe(false);
    const rkey = reactionRecordKey("at:space/photo", ADMIN);
    await reactToMoment(session(), FAMILY, "at:space/photo", "❤️");
    expect(pdsJson).toHaveBeenCalledWith(
      expect.anything(),
      "/xrpc/com.atproto.space.putRecord",
      expect.objectContaining({
        body: expect.stringContaining(rkey),
      }),
    );
    await clearMomentReaction(session(), FAMILY, "at:space/photo");
    expect(pdsJson).toHaveBeenCalledWith(
      expect.anything(),
      "/xrpc/com.atproto.space.deleteRecord",
      expect.anything(),
    );
  });

  it("rejects invalid invites, comments, and reactions", async () => {
    await expect(inviteMemberToGroup(session(), FAMILY, "not a handle")).rejects.toThrow(/handle/);
    vi.mocked(resolveDidForHandle).mockResolvedValue(ADMIN);
    await expect(inviteMemberToGroup(session(), FAMILY, "me.bsky.social")).rejects.toThrow(/already/);
    vi.mocked(resolveDidForHandle).mockResolvedValue(MEMBER);
    await expect(inviteMemberToGroup(session(), FAMILY, "them.bsky.social")).rejects.toThrow(
      /already a member/,
    );
    await expect(commentOnMoment(session(), FAMILY, "at:space/photo", "  ")).rejects.toThrow(
      /comment/,
    );
    await expect(reactToMoment(session(), FAMILY, "at:space/photo", "hello")).rejects.toThrow(
      /emoji/,
    );
    await expect(acceptGroupInvite(session(), "did:plc:missing")).rejects.toThrow(/no longer/);
  });

  it("covers DID invites, host handle fallback, and pending joins", async () => {
    await inviteMemberToGroup(session(), FAMILY, INVITEE);
    expect(groupSpaceProcedure).toHaveBeenCalled();

    vi.mocked(resolveDidForHandle).mockResolvedValue(null);
    vi.mocked(resolveHostHandle).mockResolvedValue(INVITEE);
    await inviteMemberToGroup(session(), FAMILY, "cousin.family-social-group-host.fly.dev");

    vi.mocked(resolveHostHandle).mockResolvedValue(null);
    await expect(inviteMemberToGroup(session(), FAMILY, "missing.bsky.social")).rejects.toThrow(
      /Could not find/,
    );

    await expect(commentOnMoment(session(), FAMILY, "at:space/photo", "x".repeat(301))).rejects.toThrow(
      /300/,
    );

    vi.mocked(hostProcedure).mockResolvedValue({ status: "pending" });
    await expect(acceptGroupInvite(session(), FAMILY)).rejects.toThrow(/did not admit/);
  });

  it("covers missing members, messenger-only groups, and Space create failures", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [{ did: FAMILY, handle: "the-family.example", displayName: "The Family" }],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: FAMILY,
            handle: "the-family.example",
            displayName: "Chat",
            description: "FamilySocial messenger-only group",
            memberCount: 1,
          },
          spaces: [],
        };
      }
      return { members: [] };
    });
    await expect(listGroupMembersForViewer(session(), FAMILY)).resolves.toMatchObject({
      members: [],
    });
    await expect(commentOnMoment(session(), FAMILY, "at:space/photo", "Hi")).rejects.toThrow(
      /not in your membership list/,
    );

    mockGroup();
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [{ did: FAMILY, handle: "the-family.example", displayName: "The Family" }],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: FAMILY,
            handle: "the-family.example",
            displayName: "The Family",
            description: "Everyone",
          },
          spaces: [],
        };
      }
      return { records: [], members: [] };
    });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("Forbidden"));
    await expect(reactToMoment(session(), FAMILY, "at:space/photo", "👍")).rejects.toThrow(
      /moments Space|Forbidden/,
    );
  });

  it("declines a waiting invite without joining", async () => {
    await declineGroupInvite(session(), FAMILY);
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.declineInvite",
      { group: FAMILY },
    );
    expect(hostProcedure).not.toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.requestJoin",
      expect.anything(),
    );
  });

  it("lets a non-admin leave a group", async () => {
    mockGroup({ admin: false });
    await leaveGroupAsMember(session(), FAMILY);
    expect(hostProcedure).toHaveBeenCalledWith(expect.anything(), "org.atgrp.leaveGroup", {
      group: FAMILY,
    });
  });

  it("refuses leave from a group administrator", async () => {
    await expect(leaveGroupAsMember(session(), FAMILY)).rejects.toThrow(/administrator/);
    expect(hostProcedure).not.toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.leaveGroup",
      expect.anything(),
    );
  });

  it("reports decline and leave host failures", async () => {
    vi.mocked(hostProcedure).mockRejectedValue(new Error("nope"));
    await expect(declineGroupInvite(session(), FAMILY)).rejects.toThrow(/decline/);
    mockGroup({ admin: false });
    await expect(leaveGroupAsMember(session(), FAMILY)).rejects.toThrow(/leave/);
    await expect(declineGroupInvite(session(), "did:plc:missing")).rejects.toThrow(/no longer/);
  });
});
