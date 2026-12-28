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
  resolvePdsForDid: vi.fn(async () => "https://pds.example"),
}));

vi.mock("./direct-contacts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./direct-contacts")>();
  return {
    ...actual,
    ensureContactInbox: vi.fn(async () => undefined),
    listIncomingContactRequests: vi.fn(async () => []),
    sendDirectRequest: vi.fn(async () => ({
      peerDid: "did:plc:them",
      peerHandle: "them.bsky.social",
      direct: true,
      status: "pending",
      createdAt: "2026-12-28T10:00:00.000Z",
    })),
    syncDirectRelation: vi.fn(async (_session, relation) => relation),
    directChatIsOpen: vi.fn(async (_session, relation) => relation.status === "joined"),
    removeDirectContact: vi.fn(async () => undefined),
  };
});

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
  getServiceAuthToken: vi.fn().mockResolvedValue("svc"),
}));

import { pdsJson } from "@/lib/atproto/session";
import { groupSpaceProcedure, hostProcedure, hostQuery, resolveHostHandle } from "./host";
import {
  conversationsFromGroups,
  listFamilyMembersAsContacts,
} from "./chat";
import {
  ensureContactChat,
  hiddenContactDids,
  inviterFromContactInvite,
  listContactChatConversations,
  redeemContactInvites,
  removeContactForBoth,
  requestPendingContact,
  syncAcceptedContactNotices,
} from "./contacts";
import { contactChatDescription } from "./lexicons";
import { ensureOwnInbox, inviteToGroup, listActorInvites } from "./groups";

const CONTACT = "did:plc:chatpair";
const OTHER = "did:plc:them";

function session() {
  return {
    did: "did:plc:me",
    handle: "me.bsky.social",
    scope: "atproto transition:generic",
    dpopJwk: {},
    oauth: { fetchHandler: vi.fn() },
  } as never;
}

function mockContactGroup(opts?: {
  members?: string[];
  messenger?: boolean;
  records?: Record<string, unknown>[];
  description?: string;
}) {
  const description = opts?.description ?? contactChatDescription("did:plc:me", OTHER);
  vi.mocked(hostQuery).mockImplementation(async (_session, method, params) => {
    if (method === "org.atgrp.internal.getActorGroups") {
      return {
        groups: [
          {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            memberCount: 2,
          },
        ],
      };
    }
    if (method === "org.atgrp.internal.getGroup") {
      return {
        group: {
          did: CONTACT,
          handle: "dm-pair.family-social-group-host.fly.dev",
          displayName: "Chat with them.bsky.social",
          description,
          memberCount: 2,
        },
        spaces:
          opts?.messenger === false
            ? []
            : [
                {
                  uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
                  spaceType: "social.kinspaces.community",
                },
              ],
      };
    }
    if (method === "org.atgrp.internal.listMembers") {
      return {
        members: (opts?.members ?? ["did:plc:me", OTHER]).map((did) => ({
          actor: { did, handle: did === OTHER ? "them.bsky.social" : "me.bsky.social" },
        })),
      };
    }
    if (method === "org.atgrp.internal.listSpaceRecords") {
      const collection = params?.collection;
      const records = (opts?.records ?? []).filter((record) => {
        const type = (record as { value?: { $type?: string } }).value?.$type;
        return !collection || !type || type === collection;
      });
      return { records };
    }
    if (method === "org.atgrp.internal.getActorInvites") {
      return { invites: [] };
    }
    return {};
  });
}

describe("legacy contact groups", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(pdsJson).mockResolvedValue({ uri: "at:space/new", cid: "bafy" });
    vi.mocked(resolveHostHandle).mockResolvedValue(null);
    vi.mocked(groupSpaceProcedure).mockResolvedValue({ space: "created" });
  });

  it("hides contact groups from messenger group rows", async () => {
    mockContactGroup();
    expect(
      conversationsFromGroups([
        {
          did: CONTACT,
          handle: "dm-pair.example",
          name: "Chat with them",
          description: contactChatDescription("did:plc:me", OTHER),
          memberCount: 2,
          kind: "messenger-only",
          momentsSpace: null,
          messengerSpace: `at:space/${CONTACT}/social.kinspaces.community/chat`,
        },
      ]),
    ).toEqual([]);
    const contacts = await listContactChatConversations(session());
    expect(contacts[0]?.did).toBe(OTHER);
  });

  it("creates an inbox without auto-accepting contact invites", async () => {
    vi.mocked(hostQuery).mockResolvedValue({
      invites: [
        {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
          },
        },
        {
          group: {
            did: "did:plc:family",
            handle: "the-family.family-social-group-host.fly.dev",
          },
        },
      ],
    });
    vi.mocked(hostProcedure).mockResolvedValue({ status: "admitted" });
    await redeemContactInvites(session());
    expect(hostProcedure).not.toHaveBeenCalled();
    await expect(listActorInvites(session())).resolves.toHaveLength(2);

    vi.mocked(pdsJson).mockRejectedValue(new Error("SpaceAlreadyExists"));
    await expect(ensureOwnInbox(session())).resolves.toBeUndefined();
  });

  it("covers invite write helpers", async () => {
    await inviteToGroup(session(), CONTACT, OTHER);
    expect(groupSpaceProcedure).toHaveBeenCalled();
  });

  it("rethrows unexpected inbox errors and skips malformed invites", async () => {
    vi.mocked(pdsJson).mockRejectedValue(new Error("inbox down"));
    await expect(ensureOwnInbox(session())).rejects.toThrow(/inbox down/);
    vi.mocked(pdsJson).mockRejectedValue("inbox down");
    await expect(ensureOwnInbox(session())).rejects.toBe("inbox down");

    vi.mocked(hostQuery).mockResolvedValue({
      invites: [{ group: { did: CONTACT } }, {}],
    });
    await expect(listActorInvites(session())).resolves.toEqual([]);
  });

  it("uses the contact DID when the handle cannot be resolved", async () => {
    const { resolveHandleForDid } = await import("@/lib/atproto/identity");
    vi.mocked(resolveHandleForDid).mockResolvedValue(null);
    mockContactGroup();
    const contacts = await listContactChatConversations(session());
    expect(contacts[0]?.name).toBe(OTHER);
  });

  it("skips contact groups when listing family members", async () => {
    mockContactGroup();
    await expect(
      listFamilyMembersAsContacts(session(), [
        {
          did: CONTACT,
          handle: "dm-pair.example",
          name: "Chat with them",
          description: contactChatDescription("did:plc:me", OTHER),
          memberCount: 2,
          kind: "messenger-only",
          momentsSpace: null,
          messengerSpace: `at:space/${CONTACT}/social.kinspaces.community/chat`,
        },
      ]),
    ).resolves.toEqual([]);
  });

  it("notifies the inviter after the other person joins", async () => {
    vi.mocked(pdsJson).mockImplementation(async (_session, path) => {
      if (String(path).includes("listRecords")) {
        return {
          records: [
            {
              uri: "at://pending",
              value: {
                peerDid: OTHER,
                peerHandle: "them.bsky.social",
                groupDid: CONTACT,
                status: "pending",
                createdAt: "2026-12-27T10:00:00.000Z",
              },
            },
          ],
        };
      }
      return {};
    });
    mockContactGroup();
    const notices = await syncAcceptedContactNotices(session());
    expect(notices).toEqual([
      expect.objectContaining({ peerDid: OTHER, status: "accepted" }),
    ]);
  });

  it("hides a removed contact and ends the chat for both members", async () => {
    vi.mocked(pdsJson).mockImplementation(async (_session, path) => {
      if (String(path).includes("listRecords")) {
        return {
          records: [
            {
              uri: "at://removed",
              value: {
                peerDid: OTHER,
                status: "removed",
                createdAt: "2026-12-27T11:00:00.000Z",
              },
            },
          ],
        };
      }
      return {};
    });
    mockContactGroup();
    vi.mocked(hostProcedure).mockResolvedValue({ tombstoned: true });
    await expect(removeContactForBoth(session(), OTHER)).resolves.toBeUndefined();
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.leaveGroup",
      { group: CONTACT },
    );

    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: CONTACT,
              handle: "dm-pair.family-social-group-host.fly.dev",
              displayName: "Chat with them.bsky.social",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
            viewer: { member: true, roles: [{ role: "admin" }], actions: ["group.configure"] },
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return { members: [{ actor: { did: "did:plc:me" } }, { actor: { did: OTHER } }] };
      }
      return {};
    });
    vi.mocked(hostProcedure).mockClear();
    vi.mocked(hostProcedure).mockResolvedValue({ tombstoned: true });
    await expect(removeContactForBoth(session(), OTHER)).resolves.toBeUndefined();
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.deleteGroup",
      { group: CONTACT },
    );
    mockContactGroup();
    await expect(
      hiddenContactDids(session(), [
        {
          did: CONTACT,
          handle: "dm-pair.example",
          name: "Chat with them",
          description: contactChatDescription("did:plc:me", OTHER),
          memberCount: 2,
          kind: "messenger-only",
          momentsSpace: null,
          messengerSpace: null,
        },
      ]),
    ).resolves.toEqual(new Set([OTHER]));
  });

  it("reads the inviter handle from a contact invite message", () => {
    expect(inviterFromContactInvite("FamilySocial contact request from them.bsky.social")).toBe(
      "them.bsky.social",
    );
    expect(inviterFromContactInvite("FamilySocial contact request from ")).toBeNull();
    expect(inviterFromContactInvite("Group invite")).toBeNull();
  });

  it("refuses to reopen a removed contact chat", async () => {
    vi.mocked(pdsJson).mockImplementation(async (_session, path) => {
      if (String(path).includes("listRecords")) {
        return {
          records: [
            {
              uri: "at://removed",
              value: { peerDid: OTHER, status: "removed", createdAt: "2026-12-27T11:00:00.000Z" },
            },
          ],
        };
      }
      return {};
    });
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: null,
      blockers: [expect.stringMatching(/removed/)],
    });
  });

  it("refuses a pending request to yourself or to an existing contact", async () => {
    await expect(requestPendingContact(session(), "did:plc:me")).rejects.toThrow(/yourself/);
    mockContactGroup();
    vi.mocked(pdsJson).mockResolvedValue({ records: [] });
    await expect(requestPendingContact(session(), OTHER)).resolves.toMatchObject({ pending: true });
    vi.mocked(pdsJson).mockImplementation(async (_session, path, init) => {
      if (String(path).includes("listRecords")) {
        return {
          records: String(path).includes("repo=did%3Aplc%3Ame")
            ? [{ uri: "at://joined", value: { peerDid: OTHER, direct: true, status: "joined", createdAt: "2026-12-28T10:00:00.000Z" } }]
            : [],
        };
      }
      if (String(path).includes("listRecords") || String(init?.body ?? "").includes("social.familysocial.contact.member")) {
        return { records: [{ collection: "social.familysocial.contact.member", rkey: "self", cid: "c", value: { acceptedAt: "x" } }] };
      }
      return {};
    });
    await expect(requestPendingContact(session(), OTHER)).rejects.toThrow(/already contacts/);
  });

  it("hides a one-sided contact chat and skips a chat whose roster cannot be read", async () => {
    vi.mocked(pdsJson).mockResolvedValue({ records: [] });
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.listMembers") {
        return { members: [{ actor: { did: "did:plc:me" } }] };
      }
      return {};
    });
    await expect(
      hiddenContactDids(session(), [
        {
          did: CONTACT,
          handle: "dm-pair.example",
          name: "Chat with them",
          description: contactChatDescription("did:plc:me", OTHER),
          memberCount: 1,
          kind: "messenger-only",
          momentsSpace: null,
          messengerSpace: null,
        },
      ]),
    ).resolves.toEqual(new Set([OTHER]));

    mockContactGroup();
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: CONTACT,
              handle: "dm-pair.family-social-group-host.fly.dev",
              displayName: "Chat with them.bsky.social",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") throw new Error("roster down");
      return {};
    });
    await expect(listContactChatConversations(session())).resolves.toEqual([]);
  });

  it("keeps accepted notices when the relation list or roster cannot be read", async () => {
    vi.mocked(pdsJson).mockRejectedValue(new Error("pds down"));
    await expect(syncAcceptedContactNotices(session())).resolves.toEqual([]);

    vi.mocked(pdsJson).mockImplementation(async (_session, path) => {
      if (String(path).includes("listRecords")) {
        return {
          records: [
            {
              uri: "at://accepted",
              value: {
                peerDid: OTHER,
                peerHandle: "them.bsky.social",
                status: "accepted",
                createdAt: "2026-12-27T12:00:00.000Z",
              },
            },
            {
              uri: "at://pending",
              value: {
                peerDid: "did:plc:priya",
                groupDid: CONTACT,
                status: "pending",
                createdAt: "2026-12-27T12:00:00.000Z",
              },
            },
          ],
        };
      }
      return {};
    });
    mockContactGroup();
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: CONTACT,
              handle: "dm-pair.family-social-group-host.fly.dev",
              displayName: "Chat with them.bsky.social",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with priya",
            description: contactChatDescription("did:plc:me", "did:plc:priya"),
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") throw new Error("roster down");
      return {};
    });
    await expect(syncAcceptedContactNotices(session())).resolves.toEqual([
      expect.objectContaining({ peerDid: OTHER, status: "accepted" }),
    ]);
  });

  it("reports remove failures and rejects a bad contact DID", async () => {
    await expect(removeContactForBoth(session(), "not-a-did")).rejects.toThrow(/contact/);
    vi.mocked(pdsJson).mockResolvedValue({ records: [] });
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: CONTACT,
              handle: "dm-pair.family-social-group-host.fly.dev",
              displayName: "Chat with them.bsky.social",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
            viewer: { member: true, roles: [{ role: "member" }], actions: [] },
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") throw new Error("roster down");
      return {};
    });
    vi.mocked(hostProcedure).mockRejectedValue(new Error("cannot leave"));
    await expect(removeContactForBoth(session(), OTHER)).rejects.toThrow(/leave|contact/);

    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: CONTACT,
              handle: "dm-pair.family-social-group-host.fly.dev",
              displayName: "Chat with them.bsky.social",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
            viewer: { member: true, roles: [{ role: "admin" }], actions: ["group.configure"] },
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return { members: [{ actor: { did: "did:plc:me" } }, { actor: { did: OTHER } }] };
      }
      return {};
    });
    vi.mocked(hostProcedure).mockRejectedValue(new Error("host down"));
    await expect(removeContactForBoth(session(), OTHER)).rejects.toThrow(/remove|leave|host/);
  });

});
