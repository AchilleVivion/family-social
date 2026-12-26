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
  resolveHandleForDid: vi.fn(async (did: string) =>
    did === "did:plc:me" ? "me.bsky.social" : "them.bsky.social",
  ),
}));

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
  getServiceAuthToken: vi.fn(),
}));

import { hostProcedure, hostQuery, groupSpaceProcedure } from "./host";
import {
  createFamilyGroup,
  listActorGroups,
  loadFamilyGroup,
  loadMembershipGroups,
  requireMembership,
} from "./groups";
import { loadFeed } from "./feed";
import { loadBootstrap } from "./bootstrap";
import { loadThread } from "./chat";

const session = {
  did: "did:plc:me",
  handle: "me.bsky.social",
  scope: "atproto transition:generic",
  dpopJwk: {},
  oauth: { fetchHandler: vi.fn() },
} as never;

const FAMILY = "did:plc:nl5y4jupavzzoztaodxcmm5k";

describe("membership and feed loading", () => {
  beforeEach(() => {
    vi.resetAllMocks();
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
          },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.grain.group.pool/self`,
              spaceType: "social.grain.group.pool",
            },
            {
              uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listSpaceRecords") {
        if (params?.collection === "social.grain.photo") {
          return {
            records: [
              {
                uri: "at:space/photo",
                cid: "bafy",
                repo: "did:plc:them",
                createdAt: "2026-12-25T10:00:00.000Z",
                value: {
                  $type: "social.grain.photo",
                  alt: "Sunday roast is on.",
                  createdAt: "2026-12-25T10:00:00.000Z",
                  photo: { ref: { $link: "bafycid" } },
                },
              },
            ],
          };
        }
        if (params?.collection === "social.grain.comment") {
          return {
            records: [
              {
                uri: "at:space/comment",
                cid: "bafyc",
                repo: "did:plc:me",
                createdAt: "2026-12-25T10:05:00.000Z",
                value: {
                  $type: "social.grain.comment",
                  text: "Save me a plate.",
                  subject: "at:space/photo",
                  createdAt: "2026-12-25T10:05:00.000Z",
                },
              },
            ],
          };
        }
        if (params?.collection === "social.familysocial.moment.reaction") {
          return {
            records: [
              {
                uri: "at:space/react",
                cid: "bafyr",
                repo: "did:plc:me",
                createdAt: "2026-12-25T10:06:00.000Z",
                value: {
                  $type: "social.familysocial.moment.reaction",
                  subject: "at:space/photo",
                  emoji: "❤️",
                  createdAt: "2026-12-25T10:06:00.000Z",
                },
              },
            ],
          };
        }
        if (params?.collection === "social.kinspaces.chat.message") {
          return {
            records: [
              {
                uri: "at:space/msg",
                cid: "bafym",
                repo: "did:plc:them",
                createdAt: "2026-12-25T11:00:00.000Z",
                value: {
                  $type: "social.kinspaces.chat.message",
                  text: "Who is bringing dessert on Sunday?",
                  createdAt: "2026-12-25T11:00:00.000Z",
                },
              },
            ],
          };
        }
        return { records: [] };
      }
      if (method === "org.atgrp.internal.getActor") {
        return { did: "did:plc:me", handle: "me.bsky.social", canCreateGroup: false };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return {
          members: [
            { actor: { did: "did:plc:me", handle: "me.bsky.social" } },
            { actor: { did: "did:plc:them", handle: "them.bsky.social" } },
          ],
        };
      }
      return {};
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ inviteCodeRequired: true }), { status: 200 }),
      ),
    );
  });

  it("lists only groups the signed-in user belongs to", async () => {
    await expect(listActorGroups(session)).resolves.toHaveLength(1);
    await expect(requireMembership(session, FAMILY)).resolves.toMatchObject({
      did: FAMILY,
    });
    await expect(requireMembership(session, "did:plc:other")).rejects.toThrow(
      /not a member/,
    );
  });

  it("loads a Famileo group with moments and messenger Spaces", async () => {
    const group = await loadFamilyGroup(session, {
      did: FAMILY,
      handle: "the-family.family-social-group-host.fly.dev",
    });
    expect(group.kind).toBe("famileo");
    expect(group.momentsSpace).toContain("social.grain.group.pool");
    await expect(loadMembershipGroups(session)).resolves.toHaveLength(1);
  });

  it("loads Home and group feeds from Space records", async () => {
    const home = await loadFeed(session, "home");
    expect(home.moments[0]?.caption).toBe("Sunday roast is on.");
    expect(home.moments[0]?.comments[0]?.text).toBe("Save me a plate.");
    expect(home.moments[0]?.viewerReaction).toBe("❤️");
    const group = await loadFeed(session, FAMILY);
    expect(group.moments).toHaveLength(1);
  });

  it("keeps moments when comments cannot be listed", async () => {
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
          },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.grain.group.pool/self`,
              spaceType: "social.grain.group.pool",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listSpaceRecords") {
        if (params?.collection === "social.grain.comment") throw "index down";
        if (params?.collection === "social.grain.photo") {
          return {
            records: [
              {
                uri: "at:space/photo",
                cid: "bafy",
                repo: "did:plc:them",
                createdAt: "2026-12-25T10:00:00.000Z",
                value: {
                  $type: "social.grain.photo",
                  alt: "Sunday roast is on.",
                  createdAt: "2026-12-25T10:00:00.000Z",
                },
              },
            ],
          };
        }
        return { records: [] };
      }
      return {};
    });
    const feed = await loadFeed(session, FAMILY);
    expect(feed.moments).toHaveLength(1);
    expect(feed.blockers.join(" ")).toMatch(/comments or reactions/);
  });

  it("loads bootstrap chats for groups and members", async () => {
    const data = await loadBootstrap(session);
    expect(data.groups[0]?.name).toBe("The Family");
    expect(data.conversations.some((item) => item.kind === "famileo-group")).toBe(
      true,
    );
    expect(data.inviteCodeRequired).toBe(true);
  });

  it("loads group chat messages from the messenger Space", async () => {
    const thread = await loadThread(session, `group:${FAMILY}`);
    expect(thread.messages[0]?.text).toMatch(/dessert/);
  });
});

describe("createFamilyGroup", () => {
  it("creates a Famileo group and its messenger Space", async () => {
    vi.mocked(hostProcedure).mockResolvedValue({ did: FAMILY });
    vi.mocked(groupSpaceProcedure).mockResolvedValue({
      space: `at:space/${FAMILY}/social.grain.group.pool/self`,
    });
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: FAMILY,
            handle: "cousins.family-social-group-host.fly.dev",
            displayName: "Cousins",
            description: "Famileo group for Cousins",
            memberCount: 1,
          },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.grain.group.pool/self`,
              spaceType: "social.grain.group.pool",
            },
            {
              uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      return { groups: [] };
    });

    const result = await createFamilyGroup(session, {
      displayName: "Cousins",
      address: "cousins",
      kind: "famileo",
      hostUrl: "https://family-social-group-host.fly.dev",
    });
    expect(result.group.name).toBe("Cousins");
    expect(groupSpaceProcedure).toHaveBeenCalled();
  });
});
