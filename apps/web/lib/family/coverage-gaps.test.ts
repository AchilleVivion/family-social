import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./host", () => ({
  hostQuery: vi.fn(),
  hostProcedure: vi.fn(),
  groupSpaceProcedure: vi.fn(),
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

import { getServiceAuthToken, pdsJson } from "@/lib/atproto/session";
import { HostError, groupSpaceProcedure, hostProcedure, hostQuery } from "./host";
import { loadBootstrap } from "./bootstrap";
import {
  listContacts,
  listFamilyMembersAsContacts,
  loadThread,
  sendChatMessage,
} from "./chat";
import { loadFeed, shareMoment } from "./feed";
import {
  createFamilyGroup,
  ensureGroupSpaces,
  listActorGroups,
  listMembers,
  listSpaceRecords,
} from "./groups";

const FAMILY = "did:plc:nl5y4jupavzzoztaodxcmm5k";

function session(scope = "atproto transition:generic transition:chat.bsky") {
  return {
    did: "did:plc:me",
    handle: "me.bsky.social",
    scope,
    dpopJwk: {},
    oauth: { fetchHandler: vi.fn() },
  } as never;
}

function mockGroup(opts?: {
  moments?: boolean;
  messenger?: boolean;
  description?: string;
  records?: Record<string, unknown>[];
  listError?: boolean;
}) {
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
      const spaces = [];
      if (opts?.moments !== false) {
        spaces.push({
          uri: `at:space/${FAMILY}/social.grain.group.pool/self`,
          spaceType: "social.grain.group.pool",
        });
      }
      if (opts?.messenger !== false) {
        spaces.push({
          uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
          spaceType: "social.kinspaces.community",
        });
      }
      return {
        group: {
          did: FAMILY,
          handle: "the-family.family-social-group-host.fly.dev",
          displayName: "The Family",
          description: opts?.description ?? "Everyone",
          memberCount: 2,
        },
        spaces,
      };
    }
    if (method === "org.atgrp.internal.listSpaceRecords") {
      if (opts?.listError) throw new Error("index down");
      const collection = typeof params === "object" && params ? params.collection : undefined;
      const records = (opts?.records ?? []).filter((record) => {
        const type = (record as { value?: { $type?: string } }).value?.$type;
        if (type === "social.grain.gallery") return true;
        return !collection || !type || type === collection;
      });
      return { records };
    }
    if (method === "org.atgrp.internal.listMembers") {
      return {
        members: [
          { actor: { did: "did:plc:me", handle: "me.bsky.social" } },
          { actor: { did: "did:plc:them" } },
        ],
      };
    }
    if (method === "org.atgrp.internal.getActor") {
      throw new Error("actor lookup failed");
    }
    return {};
  });
}

describe("coverage gaps for family data", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getServiceAuthToken).mockResolvedValue("svc");
    mockGroup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("describe failed")),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("records bootstrap blockers when actor and host describe fail", async () => {
    vi.mocked(pdsJson).mockRejectedValue("nope");
    const data = await loadBootstrap(session("atproto transition:generic"));
    expect(data.inviteCodeRequired).toBe(true);
    expect(data.blockers.join(" ")).toMatch(/create groups/);
    expect(data.blockers.join(" ")).toMatch(/Contacts from follows/);
  });

  it("covers contact list fallbacks and duplicate chats", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({
        follows: [{ did: "did:plc:them", handle: "them.bsky.social" }],
      })
      .mockRejectedValueOnce(new Error("chat down"));
    const withChatError = await listContacts(session());
    expect(withChatError.blockers[0]).toMatch(/Bluesky chat contacts/);

    vi.mocked(pdsJson)
      .mockResolvedValueOnce({ follows: [] })
      .mockResolvedValueOnce({
        convos: [
          {
            id: "c1",
            members: [{ did: "did:plc:me" }, { did: "did:plc:solo" }],
          },
        ],
      });
    const listed = await listContacts(session());
    expect(listed.conversations[0]?.name).toBe("did:plc:solo");
  });

  it("loads a contact thread through PDS chat and the chat service fallback", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({ convo: { id: "convo-1" } })
      .mockResolvedValueOnce({
        messages: [
          { id: "m2", text: "later", sentAt: "2026-12-25T12:00:00.000Z", sender: { did: "did:plc:me" } },
          { id: "m1", sender: { did: "did:plc:them" } },
        ],
      });
    const thread = await loadThread(session(), "contact:did:plc:them");
    expect(thread.messages).toHaveLength(2);

    vi.mocked(pdsJson).mockRejectedValue(new Error("proxy failed"));
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ convo: { id: "convo-2" } }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ messages: [] }), { status: 200 }),
        ),
    );
    await expect(loadThread(session(), "contact:did:plc:them")).resolves.toMatchObject({
      messages: [],
    });
  });

  it("reports contact thread failures from the chat service", async () => {
    vi.mocked(pdsJson).mockRejectedValue(new Error("proxy failed"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "AuthMissing" }), { status: 401 }),
      ),
    );
    const thread = await loadThread(session(), "contact:did:plc:them");
    expect(thread.blockers[0]).toMatch(/could not load/);
  });

  it("sends a contact chat message", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({ convo: { id: "convo-1" } })
      .mockResolvedValueOnce({});
    await sendChatMessage(session(), "contact:did:plc:them", "Hi");
    expect(pdsJson).toHaveBeenCalled();
    await expect(sendChatMessage(session(), "nope", "Hi")).rejects.toThrow(/Unknown chat/);
  });

  it("covers group chat empty, missing, and unreadable Spaces", async () => {
    mockGroup({
      records: [
        {
          uri: "at:space/empty",
          cid: "bafy",
          repo: "did:plc:them",
          createdAt: "2026-12-25T10:00:00.000Z",
          value: {
            $type: "social.kinspaces.chat.message",
            createdAt: "2026-12-25T10:00:00.000Z",
          },
        },
        {
          uri: "at:space/msg",
          cid: "bafy2",
          repo: "did:plc:them",
          createdAt: "2026-12-25T11:00:00.000Z",
          value: {
            $type: "social.kinspaces.chat.message",
            text: "hello",
            createdAt: "2026-12-25T11:00:00.000Z",
          },
        },
      ],
    });
    const thread = await loadThread(session(), `group:${FAMILY}`);
    expect(thread.messages.map((item) => item.text)).toEqual(["hello"]);

    mockGroup({ messenger: false });
    vi.mocked(groupSpaceProcedure).mockRejectedValue("nope");
    const missing = await loadThread(session(), `group:${FAMILY}`);
    expect(missing.blockers[0]).toMatch(/messenger Space/);

    mockGroup({ listError: true });
    const unread = await loadThread(session(), `group:${FAMILY}`);
    expect(unread.blockers[0]).toMatch(/Could not read messages/);

    let actorGroupCalls = 0;
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        actorGroupCalls += 1;
        if (actorGroupCalls === 1) {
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
        return { groups: [] };
      }
      return {};
    });
    const gone = await loadThread(session(), `group:${FAMILY}`);
    expect(gone.blockers[0]).toMatch(/not a member/);
  });

  it("covers feed photo refs, skipped records, and share failures", async () => {
    mockGroup({
      records: [
        {
          uri: "at:space/skip",
          cid: "bafy",
          repo: "did:plc:them",
          createdAt: "2026-12-25T09:00:00.000Z",
          value: { $type: "social.grain.gallery", caption: "skip" },
        },
        {
          uri: "at:space/caption",
          cid: "bafy",
          repo: "did:plc:them",
          createdAt: "2026-12-25T09:30:00.000Z",
          value: { $type: "app.bsky.feed.post", caption: "From caption field" },
        },
        {
          uri: "at:space/photo",
          cid: "bafy",
          repo: "did:plc:them",
          createdAt: "2026-12-25T10:00:00.000Z",
          value: {
            $type: "social.grain.photo",
            photo: { ref: "bafycid" },
          },
        },
        {
          uri: "at:space/embed",
          cid: "bafy",
          repo: "did:plc:them",
          createdAt: "2026-12-25T10:30:00.000Z",
          value: {
            $type: "app.bsky.feed.post",
            text: "embed",
            embed: { images: [{ image: { ref: { $link: "bafyembed" } } }] },
          },
        },
      ],
    });
    const feed = await loadFeed(session(), "home");
    expect(feed.moments.some((moment) => moment.caption === "From caption field")).toBe(true);
    expect(feed.moments.some((moment) => moment.photoUrl?.includes("bafycid"))).toBe(true);
    const groupFeed = await loadFeed(session(), FAMILY);
    expect(groupFeed.moments.length).toBeGreaterThan(1);
    expect(groupFeed.moments[0]?.createdAt >= groupFeed.moments[1]?.createdAt).toBe(true);

    mockGroup({ listError: true });
    const failed = await loadFeed(session(), FAMILY);
    expect(failed.blockers[0]).toMatch(/Could not read moments/);

    mockGroup({ description: "FamilySocial messenger-only group", moments: false });
    await expect(loadFeed(session(), FAMILY)).resolves.toMatchObject({
      blockers: ["That Famileo group is not in your membership list."],
    });
    await expect(shareMoment(session(), FAMILY, "nope")).rejects.toThrow(/Famileo/);

    mockGroup({ moments: false, messenger: false });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("Forbidden"));
    await expect(shareMoment(session(), FAMILY, "nope")).rejects.toThrow(/Forbidden/);
    await expect(sendChatMessage(session(), `group:${FAMILY}`, "hi")).rejects.toThrow(
      /could not be created/,
    );

    mockGroup();
    const member = session() as { oauth: { fetchHandler: ReturnType<typeof vi.fn> } };
    member.oauth.fetchHandler.mockResolvedValue(
      new Response(JSON.stringify({ message: "blob failed" }), { status: 500 }),
    );
    await expect(
      shareMoment(member as never, FAMILY, "pic", {
        bytes: Buffer.from("x"),
        mimeType: "image/png",
      }),
    ).rejects.toThrow(/blob failed/);
  });

  it("covers group pagination, invalid handles, and SpaceAlreadyExists", async () => {
    vi.mocked(hostQuery)
      .mockResolvedValueOnce({
        groups: [{ did: FAMILY, handle: "the-family.example" }],
        cursor: "next",
      })
      .mockResolvedValueOnce({ groups: [] })
      .mockResolvedValueOnce({
        members: [{ actor: { did: "did:plc:a" } }],
        cursor: "m2",
      })
      .mockResolvedValueOnce({ members: [] })
      .mockResolvedValueOnce({ records: [{ uri: "r1" }], cursor: "r2" })
      .mockResolvedValueOnce({ records: [] });
    await expect(listActorGroups(session())).resolves.toHaveLength(1);
    await expect(listMembers(session(), FAMILY)).resolves.toHaveLength(1);
    await expect(listSpaceRecords(session(), FAMILY, "space")).resolves.toHaveLength(1);

    await expect(
      createFamilyGroup(session(), {
        displayName: "Nope",
        address: "!!!",
        kind: "famileo",
        hostUrl: "https://family-social-group-host.fly.dev",
      }),
    ).rejects.toThrow(/address/);

    vi.mocked(hostProcedure).mockResolvedValue({ did: FAMILY });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(
      new HostError(400, "SpaceAlreadyExists", "exists"),
    );
    mockGroup();
    const created = await createFamilyGroup(session(), {
      displayName: "Cousins",
      address: "cousins",
      kind: "famileo",
      hostUrl: "https://family-social-group-host.fly.dev",
    });
    expect(created.group.did).toBe(FAMILY);

    vi.mocked(groupSpaceProcedure).mockRejectedValue("cannot create");
    const ensured = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "g",
      name: "The Family",
      description: "",
      memberCount: 1,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: null,
    });
    expect(ensured.blockers.join(" ")).toMatch(/could not be created/);

    vi.mocked(hostProcedure).mockResolvedValue({ did: FAMILY });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("Forbidden"));
    mockGroup();
    const partial = await createFamilyGroup(session(), {
      displayName: "Cousins",
      address: "cousins",
      kind: "famileo",
      hostUrl: "https://family-social-group-host.fly.dev",
    });
    expect(partial.blockers[0]).toMatch(/modality Spaces/);
  });

  it("drops follow contacts that are already listed as group members", async () => {
    vi.mocked(pdsJson).mockResolvedValue({
      follows: [{ did: "did:plc:them", handle: "them.bsky.social" }],
      convos: [],
    });
    const data = await loadBootstrap(session());
    expect(data.conversations.filter((item) => item.did === "did:plc:them")).toHaveLength(1);
  });

  it("hides member contacts when the roster cannot be read", async () => {
    vi.mocked(hostQuery).mockRejectedValue(new Error("no roster"));
    await expect(
      listFamilyMembersAsContacts(session(), [
        {
          did: FAMILY,
          handle: "g",
          name: "The Family",
          description: "",
          memberCount: 1,
          kind: "famileo",
          momentsSpace: null,
          messengerSpace: null,
        },
      ]),
    ).resolves.toEqual([]);
  });
});
