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
}));

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
  getServiceAuthToken: vi.fn().mockResolvedValue("svc"),
}));

import { pdsJson } from "@/lib/atproto/session";
import { HostError, groupSpaceProcedure, hostProcedure, hostQuery, resolveHostHandle } from "./host";
import {
  conversationsFromGroups,
  listFamilyMembersAsContacts,
  loadThread,
  sendChatMessage,
} from "./chat";
import {
  contactChatHandle,
  contactChatLabel,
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

describe("contact Spaces", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(pdsJson).mockResolvedValue({ uri: "at:space/new", cid: "bafy" });
    vi.mocked(resolveHostHandle).mockResolvedValue(null);
    vi.mocked(groupSpaceProcedure).mockResolvedValue({ space: "created" });
  });

  it("builds a stable contact handle from both DIDs", () => {
    expect(contactChatLabel("did:plc:b", "did:plc:a")).toBe(
      contactChatLabel("did:plc:a", "did:plc:b"),
    );
    expect(contactChatHandle("did:plc:me", OTHER, "https://family-social-group-host.fly.dev")).toMatch(
      /^dm-[0-9a-f]{16}\.family-social-group-host\.fly\.dev$/,
    );
  });

  it("creates a contact group and reads messages from its messenger Space", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method, params) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: vi.mocked(hostProcedure).mock.calls.length
            ? [
                {
                  did: CONTACT,
                  handle: "dm-pair.family-social-group-host.fly.dev",
                  displayName: "Chat with them.bsky.social",
                  memberCount: 2,
                },
              ]
            : [],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
            memberCount: 2,
          },
          spaces: [
            {
              uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return {
          members: [
            { actor: { did: "did:plc:me" } },
            { actor: { did: OTHER, handle: "them.bsky.social" } },
          ],
        };
      }
      if (method === "org.atgrp.internal.listSpaceRecords") {
        if (params?.collection === "social.kinspaces.chat.message") {
          return {
            records: [
              {
                uri: "at:space/msg",
                cid: "bafy",
                repo: OTHER,
                createdAt: "2026-12-25T12:00:00.000Z",
                value: {
                  $type: "social.kinspaces.chat.message",
                  text: "See you Sunday",
                  createdAt: "2026-12-25T12:00:00.000Z",
                },
              },
            ],
          };
        }
        return { records: [] };
      }
      return {};
    });
    vi.mocked(hostProcedure).mockResolvedValue({ did: CONTACT });

    const thread = await loadThread(session(), `contact:${OTHER}`);
    expect(thread.messages[0]?.text).toBe("See you Sunday");
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.createGroup",
      expect.objectContaining({
        joinPolicy: "invite",
      }),
    );
    expect(vi.mocked(hostProcedure).mock.calls[0]?.[2]).not.toHaveProperty("stewards");

    await sendChatMessage(session(), `contact:${OTHER}`, "On my way");
    expect(pdsJson).toHaveBeenCalled();
  });

  it("does not auto-join an existing contact group from a pending invite", async () => {
    vi.mocked(resolveHostHandle).mockResolvedValue(CONTACT);
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return { groups: [] };
      }
      return {};
    });

    const result = await ensureContactChat(session(), OTHER);
    expect(result.group).toBeNull();
    expect(result.blockers.join(" ")).toMatch(/Accept the contact request/);
    expect(hostProcedure).not.toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.requestJoin",
      expect.anything(),
    );
  });

  it("reports founder and membership blockers", async () => {
    vi.mocked(hostQuery).mockResolvedValue({ groups: [] });
    vi.mocked(hostProcedure).mockRejectedValue(
      new HostError(403, "NotAllowed", "founders only"),
    );
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: null,
      blockers: [expect.stringMatching(/founder/)],
    });

    await expect(ensureContactChat(session(), "did:plc:me")).resolves.toMatchObject({
      blockers: [expect.stringMatching(/yourself/)],
    });

    vi.mocked(resolveHostHandle).mockResolvedValue(CONTACT);
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: null,
      blockers: [expect.stringMatching(/not a member/)],
    });
  });

  it("invites the other person when they are not a member yet", async () => {
    mockContactGroup({ members: ["did:plc:me"] });
    const result = await ensureContactChat(session(), OTHER);
    expect(groupSpaceProcedure).toHaveBeenCalled();
    expect(result.group).toBeNull();
    expect(result.blockers.join(" ")).toMatch(/not in this chat yet/);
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

  it("retries create and stays pending after HandleTaken", async () => {
    vi.mocked(hostQuery)
      .mockResolvedValueOnce({ groups: [] })
      .mockImplementation(async (_session, method) => {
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
            spaces: [
              {
                uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
                spaceType: "social.kinspaces.community",
              },
            ],
          };
        }
        if (method === "org.atgrp.internal.listMembers") {
          return { members: [{ actor: { did: "did:plc:me" } }, { actor: { did: OTHER } }] };
        }
        return { records: [] };
      });
    vi.mocked(hostProcedure).mockResolvedValueOnce({ did: CONTACT });
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: { did: CONTACT },
    });

    vi.mocked(hostQuery).mockResolvedValue({ groups: [] });
    vi.mocked(resolveHostHandle).mockResolvedValueOnce(null).mockResolvedValue(CONTACT);
    vi.mocked(hostProcedure).mockRejectedValue(
      new HostError(400, "HandleTaken", "taken"),
    );
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: null,
    });
  });

  it("covers invite write helpers", async () => {
    await inviteToGroup(session(), CONTACT, OTHER);
    expect(groupSpaceProcedure).toHaveBeenCalled();
  });

  it("returns blockers when a contact chat cannot be opened", async () => {
    vi.mocked(hostQuery).mockResolvedValue({ groups: [] });
    vi.mocked(hostProcedure).mockRejectedValue(
      new HostError(403, "NotAllowed", "founders only"),
    );
    await expect(loadThread(session(), `contact:${OTHER}`)).resolves.toMatchObject({
      messages: [],
      blockers: [expect.stringMatching(/founder/)],
    });
    await expect(sendChatMessage(session(), `contact:${OTHER}`, "Hi")).rejects.toThrow(
      /founder/,
    );
  });

  it("records invite and roster failures", async () => {
    mockContactGroup({ members: ["did:plc:me"] });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("no inbox"));
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/no inbox/)],
    });

    mockContactGroup({ members: ["did:plc:me"] });
    vi.mocked(groupSpaceProcedure).mockRejectedValue("invite failed");
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/Could not invite/)],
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
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
          },
          spaces: [
            {
              uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listMembers") throw "roster down";
      return { records: [] };
    });
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/Could not read who is in this contact chat/)],
    });
  });

  it("stays pending after a taken handle and keeps going when invites fail", async () => {
    vi.mocked(resolveHostHandle).mockResolvedValueOnce(null).mockResolvedValue(CONTACT);
    vi.mocked(hostProcedure).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.createGroup") {
        throw new HostError(400, "HandleTaken", "taken");
      }
      return {};
    });
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return { groups: [] };
      }
      return { records: [] };
    });
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: null,
    });

    vi.mocked(pdsJson).mockRejectedValue(new Error("inbox down"));
    vi.mocked(hostQuery).mockRejectedValue(new Error("invites down"));
    await expect(redeemContactInvites(session())).resolves.toBeUndefined();

    vi.mocked(hostQuery).mockResolvedValue({
      invites: [
        {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
          },
        },
      ],
    });
    vi.mocked(hostProcedure).mockRejectedValue(new Error("stale invite"));
    await expect(redeemContactInvites(session())).resolves.toBeUndefined();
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

  it("refuses to send when the contact messenger Space is missing", async () => {
    mockContactGroup({ messenger: false });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("Forbidden"));
    await expect(sendChatMessage(session(), `contact:${OTHER}`, "Hi")).rejects.toThrow(
      /messenger Space|Forbidden/,
    );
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

  it("reports a taken handle that cannot be resolved", async () => {
    vi.mocked(hostQuery).mockResolvedValue({ groups: [] });
    vi.mocked(resolveHostHandle).mockResolvedValue(null);
    vi.mocked(hostProcedure).mockRejectedValue(
      new HostError(400, "HandleTaken", "taken"),
    );
    await expect(ensureContactChat(session(), OTHER)).resolves.toMatchObject({
      group: null,
      blockers: [expect.stringMatching(/taken/)],
    });
  });

  it("keeps a handle invite pending and does not list the contact yet", async () => {
    vi.mocked(pdsJson).mockImplementation(async (_session, path) => {
      if (String(path).includes("listRecords")) return { records: [] };
      return { uri: "at://did:plc:me/social.familysocial.contact.state/abc" };
    });
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: vi.mocked(hostProcedure).mock.calls.length
            ? [
                {
                  did: CONTACT,
                  handle: "dm-pair.family-social-group-host.fly.dev",
                  displayName: "Chat with them.bsky.social",
                },
              ]
            : [],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: CONTACT,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with them.bsky.social",
            description: contactChatDescription("did:plc:me", OTHER),
            memberCount: 1,
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return { members: [{ actor: { did: "did:plc:me" } }] };
      }
      return { records: [] };
    });
    vi.mocked(hostProcedure).mockResolvedValue({ did: CONTACT });

    await expect(requestPendingContact(session(), OTHER)).resolves.toMatchObject({
      did: OTHER,
      pending: true,
    });
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.createGroup",
      expect.not.objectContaining({ stewards: expect.anything() }),
    );
    await expect(listContactChatConversations(session())).resolves.toEqual([]);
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
    await expect(requestPendingContact(session(), OTHER)).rejects.toThrow(/already contacts/);
  });

  it("keeps a pending request when the contact chat already has both people after a roster error", async () => {
    mockContactGroup({ members: ["did:plc:me"] });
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
          },
          spaces: [
            {
              uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        throw new Error("roster down");
      }
      return {};
    });
    await expect(requestPendingContact(session(), OTHER)).resolves.toMatchObject({
      did: OTHER,
      pending: true,
    });
  });

  it("treats a contact chat as already open after a roster read recovers", async () => {
    let rosterReads = 0;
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
          },
          spaces: [
            {
              uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        rosterReads += 1;
        if (rosterReads === 1) throw new Error("roster down");
        return { members: [{ actor: { did: "did:plc:me" } }, { actor: { did: OTHER } }] };
      }
      return {};
    });
    await expect(requestPendingContact(session(), OTHER)).resolves.toMatchObject({
      did: OTHER,
      pending: false,
    });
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

  it("hides a contact when the other person removed the relationship", async () => {
    vi.mocked(pdsJson).mockImplementation(async (_session, path) => {
      if (String(path).includes("repo=did%3Aplc%3Athem") || String(path).includes("repo=did:plc:them")) {
        return {
          records: [
            {
              uri: "at://their-removed",
              value: {
                peerDid: "did:plc:me",
                status: "removed",
                createdAt: "2026-12-27T12:00:00.000Z",
              },
            },
          ],
        };
      }
      if (String(path).includes("listRecords")) return { records: [] };
      return {};
    });
    await expect(hiddenContactDids(session(), [], [OTHER])).resolves.toEqual(
      new Set([OTHER]),
    );
  });
});
