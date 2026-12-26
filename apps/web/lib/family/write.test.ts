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
import {
  HostError,
  hostProcedure,
  hostQuery,
  groupSpaceProcedure,
  groupSpaceQuery,
} from "./host";
import { shareMoment } from "./feed";
import { listContacts, loadThread, sendChatMessage } from "./chat";
import { ensureGroupSpaces, createFamilyGroup } from "./groups";
import { loadFeed } from "./feed";

const FAMILY = "did:plc:nl5y4jupavzzoztaodxcmm5k";

function session() {
  return {
    did: "did:plc:me",
    handle: "me.bsky.social",
    scope: "atproto transition:generic",
    dpopJwk: {},
    oauth: { fetchHandler: vi.fn() },
  } as never;
}

function mockGroup(opts?: { moments?: boolean; messenger?: boolean; description?: string }) {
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
      if (params?.collection === "app.bsky.feed.post") {
        return {
          records: [
            {
              uri: "at:space/post",
              cid: "bafyp",
              repo: "did:plc:them",
              createdAt: "2026-12-24T10:00:00.000Z",
              value: { $type: "app.bsky.feed.post", text: "Hello family", createdAt: "2026-12-24T10:00:00.000Z" },
            },
          ],
        };
      }
      return { records: [] };
    }
    return {};
  });
}

describe("sharing and chat writes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGroup();
    vi.mocked(pdsJson).mockResolvedValue({ uri: "at:space/new", cid: "bafy" });
  });

  it("shares a caption into the moments Space", async () => {
    await shareMoment(session(), FAMILY, "Sunday roast");
    expect(pdsJson).toHaveBeenCalled();
  });

  it("uploads a photo then writes a Grain photo record", async () => {
    const member = session() as { oauth: { fetchHandler: ReturnType<typeof vi.fn> } };
    member.oauth.fetchHandler.mockResolvedValue(
      new Response(JSON.stringify({ blob: { ref: { $link: "bafyimg" } } }), { status: 200 }),
    );
    const png = Buffer.alloc(24);
    png[0] = 0x89;
    png[1] = 0x50;
    png[2] = 0x4e;
    png[3] = 0x47;
    png.writeUInt32BE(10, 16);
    png.writeUInt32BE(8, 20);
    await shareMoment(member as never, FAMILY, "Roast", {
      bytes: png,
      mimeType: "image/png",
    });
    expect(member.oauth.fetchHandler).toHaveBeenCalled();
    expect(pdsJson).toHaveBeenCalled();
  });

  it("rejects oversized photos and missing membership", async () => {
    await expect(
      shareMoment(session(), FAMILY, "big", {
        bytes: Buffer.alloc(1_000_001),
        mimeType: "image/jpeg",
      }),
    ).rejects.toThrow(/1 MB/);
    await expect(shareMoment(session(), "did:plc:other", "nope")).rejects.toThrow(/not a member/);
  });

  it("sends a group chat message", async () => {
    await sendChatMessage(session(), `group:${FAMILY}`, "Dessert is mine");
    expect(pdsJson).toHaveBeenCalled();
  });

  it("lists follows as contacts", async () => {
    vi.mocked(pdsJson).mockResolvedValueOnce({
      follows: [{ did: "did:plc:follow", handle: "follow.bsky.social", displayName: "Follow" }],
    });
    const result = await listContacts(session());
    expect(result.conversations.map((item) => item.name)).toEqual(["Follow"]);
  });

  it("includes caption posts in the feed", async () => {
    const feed = await loadFeed(session(), FAMILY);
    expect(feed.moments.some((moment) => moment.caption === "Hello family")).toBe(true);
  });
});

describe("missing Spaces", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reports a blocker when a moments Space cannot be created", async () => {
    mockGroup({ moments: false, messenger: false });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(new Error("Forbidden"));
    const feed = await loadFeed(session(), FAMILY);
    expect(feed.moments).toEqual([]);
    expect(feed.blockers[0]).toMatch(/moments Space/);
  });

  it("creates missing Spaces when the admin token works", async () => {
    mockGroup({ moments: false, messenger: false });
    vi.mocked(groupSpaceProcedure).mockResolvedValue({ space: "created" });
    vi.mocked(groupSpaceQuery).mockResolvedValue({
      value: { displayName: "Member", default: true },
    });
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: null,
    });
    expect(result.group.momentsSpace).toBe("created");
    expect(result.group.messengerSpace).toBe("created");
    expect(groupSpaceProcedure).toHaveBeenCalledWith(
      expect.anything(),
      FAMILY,
      `at:space/${FAMILY}/org.atgrp.members/self`,
      "com.atproto.space.putRecord",
      expect.objectContaining({
        rkey: "member",
        record: expect.objectContaining({
          permissions: ["space:*?manage=create"],
        }),
      }),
    );
  });

  it("lets a member create a Space after an admin grants space.create", async () => {
    mockGroup({ moments: false, messenger: false });
    vi.mocked(groupSpaceQuery).mockResolvedValue({
      value: { displayName: "Member", default: true, permissions: [] },
    });
    vi.mocked(groupSpaceProcedure).mockImplementation(
      async (_session, _group, _space, method) => {
        if (method === "com.atproto.space.putRecord") return { uri: "role" };
        const creates = vi
          .mocked(groupSpaceProcedure)
          .mock.calls.filter((call) => call[3] === "com.atproto.space.createSpace");
        if (creates.length === 1) {
          throw new Error("no role of yours may act as the group in this space");
        }
        return { space: "created" };
      },
    );
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: null,
    });
    expect(result.group.momentsSpace).toBe("created");
    expect(result.blockers).toEqual([]);
  });

  it("asks for a group admin when a member cannot create a Space", async () => {
    mockGroup({ moments: false, messenger: true });
    vi.mocked(groupSpaceQuery).mockRejectedValue(new Error("Forbidden"));
    vi.mocked(groupSpaceProcedure).mockRejectedValue(
      new Error("no role of yours may act as the group in this space"),
    );
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    expect(result.blockers[0]).toMatch(/space.create/);
  });

  it("skips the member role write when space.create is already granted", async () => {
    mockGroup({ moments: false, messenger: true });
    vi.mocked(groupSpaceQuery).mockResolvedValue({
      value: {
        displayName: "Member",
        default: false,
        permissions: ["space:*?manage=create"],
      },
    });
    vi.mocked(groupSpaceProcedure).mockResolvedValue({ space: "created" });
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    expect(result.group.momentsSpace).toBe("created");
    expect(groupSpaceProcedure).not.toHaveBeenCalledWith(
      expect.anything(),
      FAMILY,
      expect.anything(),
      "com.atproto.space.putRecord",
      expect.anything(),
    );
  });

  it("treats an existing Space as created and fills a missing member role name", async () => {
    mockGroup({ moments: false, messenger: true });
    vi.mocked(groupSpaceQuery).mockResolvedValue({});
    vi.mocked(groupSpaceProcedure).mockImplementation(
      async (_session, _group, _space, method) => {
        if (method === "com.atproto.space.putRecord") return { uri: "role" };
        throw new HostError(409, "SpaceAlreadyExists", "SpaceAlreadyExists");
      },
    );
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    expect(result.group.momentsSpace).toBe(
      `at:space/${FAMILY}/social.grain.group.pool/self`,
    );
  });

  it("treats a Space that appears after the role grant as created", async () => {
    mockGroup({ moments: false, messenger: true });
    vi.mocked(groupSpaceQuery).mockResolvedValue({
      value: { displayName: "Member", default: true },
    });
    vi.mocked(groupSpaceProcedure).mockImplementation(
      async (_session, _group, _space, method) => {
        if (method === "com.atproto.space.putRecord") return { uri: "role" };
        const creates = vi
          .mocked(groupSpaceProcedure)
          .mock.calls.filter((call) => call[3] === "com.atproto.space.createSpace");
        if (creates.length === 1) {
          throw new Error("no role of yours may act as the group in this space");
        }
        throw new HostError(409, "SpaceAlreadyExists", "already exists");
      },
    );
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    expect(result.group.momentsSpace).toBe(
      `at:space/${FAMILY}/social.grain.group.pool/self`,
    );
  });

  it("reports a retry failure after granting space.create", async () => {
    mockGroup({ moments: false, messenger: true });
    vi.mocked(groupSpaceQuery).mockResolvedValue({
      value: { displayName: "Member" },
    });
    vi.mocked(groupSpaceProcedure).mockImplementation(
      async (_session, _group, _space, method) => {
        if (method === "com.atproto.space.putRecord") return { uri: "role" };
        throw new Error("no role of yours may make spaces");
      },
    );
    const result = await ensureGroupSpaces(session(), {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
      name: "The Family",
      description: "",
      memberCount: 2,
      kind: "famileo",
      momentsSpace: null,
      messengerSpace: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    expect(result.blockers[0]).toMatch(/may make spaces/);
  });

  it("creates a messenger-only group without a moments Space", async () => {
    vi.mocked(hostProcedure).mockResolvedValue({ did: FAMILY });
    vi.mocked(groupSpaceProcedure).mockResolvedValue({
      space: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    mockGroup({ moments: false, description: "FamilySocial messenger-only group" });
    const result = await createFamilyGroup(session(), {
      displayName: "Cousins",
      kind: "messenger-only",
      inviteCode: "abc",
      hostUrl: "https://family-social-group-host.fly.dev",
    });
    expect(result.group.kind).toBe("messenger-only");
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.createGroup",
      expect.objectContaining({
        handle: expect.stringMatching(
          /^fs-[0-9a-f]{16}\.family-social-group-host\.fly\.dev$/,
        ),
        displayName: "Cousins",
      }),
    );
  });

  it("retries createGroup when the generated handle is taken", async () => {
    vi.mocked(hostProcedure)
      .mockRejectedValueOnce(new HostError(400, "HandleTaken", "taken"))
      .mockResolvedValue({ did: FAMILY });
    vi.mocked(groupSpaceProcedure).mockResolvedValue({
      space: `at:space/${FAMILY}/social.kinspaces.community/chat`,
    });
    mockGroup({ moments: false, description: "FamilySocial messenger-only group" });
    const result = await createFamilyGroup(session(), {
      displayName: "Cousins",
      kind: "messenger-only",
      hostUrl: "https://family-social-group-host.fly.dev",
    });
    expect(result.group.did).toBe(FAMILY);
    const createCalls = vi
      .mocked(hostProcedure)
      .mock.calls.filter((call) => call[1] === "org.atgrp.internal.createGroup");
    expect(createCalls).toHaveLength(2);
    expect(createCalls[0]?.[2]).not.toEqual(createCalls[1]?.[2]);
  });

  it("gives up after repeated generated-handle collisions", async () => {
    vi.mocked(hostProcedure).mockRejectedValue(new HostError(400, "HandleTaken", "taken"));
    await expect(
      createFamilyGroup(session(), {
        displayName: "Cousins",
        kind: "famileo",
        hostUrl: "https://family-social-group-host.fly.dev",
      }),
    ).rejects.toThrow(/taken/);
  });
});


describe("contact threads", () => {
  it("returns unknown chat for a bad id", async () => {
    await expect(loadThread(session(), "nope")).resolves.toEqual({
      messages: [],
      blockers: ["Unknown chat."],
    });
  });
});
