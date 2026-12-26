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

import { hostQuery } from "./host";
import {
  chatIdForGroup,
  inboxCursor,
  loadMessengerInbox,
  newInboxEvents,
  previewText,
} from "./inbox";

const FAMILY = "did:plc:nl5y4jupavzzoztaodxcmm5k";
const CONTACT = "did:plc:contactgroup";
const STRANGER = "did:plc:stranger";

function session() {
  return {
    did: "did:plc:me",
    handle: "me.bsky.social",
    scope: "atproto transition:generic",
    dpopJwk: {},
    oauth: { fetchHandler: vi.fn() },
  } as never;
}

describe("messenger inbox", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("maps group and contact chats and skips foreign contact descriptions", () => {
    expect(chatIdForGroup({ did: FAMILY, description: "Famileo" }, "did:plc:me")).toBe(
      `group:${FAMILY}`,
    );
    expect(
      chatIdForGroup(
        {
          did: CONTACT,
          description: "FamilySocial contact chat did:plc:me did:plc:priya",
        },
        "did:plc:me",
      ),
    ).toBe("contact:did:plc:priya");
    expect(
      chatIdForGroup(
        {
          did: STRANGER,
          description: "FamilySocial contact chat did:plc:a did:plc:b",
        },
        "did:plc:me",
      ),
    ).toBeNull();
  });

  it("truncates previews and diffs inbox snapshots", () => {
    expect(previewText("  hello   family  ")).toBe("hello family");
    expect(previewText("x".repeat(90)).endsWith("…")).toBe(true);
    const previous = inboxCursor([
      {
        chatId: "group:a",
        conversationName: "A",
        messageId: "1",
        author: "a",
        preview: "hi",
        createdAt: "t",
        mine: false,
      },
    ]);
    expect(
      newInboxEvents(previous, [
        {
          chatId: "group:a",
          conversationName: "A",
          messageId: "2",
          author: "a",
          preview: "next",
          createdAt: "t2",
          mine: false,
        },
      ]),
    ).toHaveLength(1);
  });

  it("lists latest messages only from groups the member belongs to", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method, params) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            { did: FAMILY, handle: "the-family.example", displayName: "The Family" },
            { did: CONTACT, handle: "dm.example", displayName: "Priya chat" },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        if (params?.group === CONTACT) {
          return {
            group: {
              did: CONTACT,
              handle: "dm.example",
              displayName: "Priya chat",
              description: "FamilySocial contact chat did:plc:me did:plc:priya",
            },
            spaces: [
              {
                uri: `at:space/${CONTACT}/social.kinspaces.community/chat`,
                spaceType: "social.kinspaces.community",
              },
            ],
          };
        }
        return {
          group: {
            did: FAMILY,
            handle: "the-family.example",
            displayName: "The Family",
            description: "Everyone",
          },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.listSpaceRecords") {
        if (params?.group === STRANGER) {
          throw new Error("should not read a group the user is not in");
        }
        const text =
          params?.group === CONTACT ? "Picnic photos coming." : "Who is bringing dessert?";
        return {
          records: [
            {
              uri: `at:space/${params?.group}/msg`,
              cid: "bafy",
              repo: "did:plc:them",
              createdAt: "2026-12-26T10:00:00.000Z",
              value: { text, createdAt: "2026-12-26T10:00:00.000Z" },
            },
          ],
        };
      }
      return {};
    });

    const inbox = await loadMessengerInbox(session());
    expect(inbox.items.map((item) => item.chatId).sort()).toEqual(
      [`contact:did:plc:priya`, `group:${FAMILY}`].sort(),
    );
    expect(inbox.items.some((item) => item.preview.includes("dessert"))).toBe(true);
    expect(hostQuery).not.toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.listSpaceRecords",
      expect.objectContaining({ group: STRANGER }),
    );
  });

  it("records a blocker when a member Space cannot be read", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return { groups: [{ did: FAMILY, handle: "g", displayName: "The Family" }] };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: { did: FAMILY, handle: "g", displayName: "The Family", description: "" },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      throw new Error("space down");
    });
    const inbox = await loadMessengerInbox(session());
    expect(inbox.items).toEqual([]);
    expect(inbox.blockers[0]).toMatch(/The Family/);
  });

  it("skips groups without a messenger Space and records that are not text", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method, params) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            { did: FAMILY, handle: "g", displayName: "The Family" },
            { did: "did:plc:empty", handle: "empty", displayName: "Empty" },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        if (params?.group === "did:plc:empty") {
          return {
            group: {
              did: "did:plc:empty",
              handle: "empty",
              displayName: "Empty",
              description: "",
            },
            spaces: [],
          };
        }
        return {
          group: { did: FAMILY, handle: "g", displayName: "The Family", description: "" },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      return {
        records: [
          {
            uri: "at:space/empty-text",
            cid: "bafy",
            repo: "did:plc:them",
            createdAt: "2026-12-26T10:00:00.000Z",
            value: { createdAt: "2026-12-26T10:00:00.000Z" },
          },
        ],
      };
    });
    const inbox = await loadMessengerInbox(session());
    expect(inbox.items).toEqual([]);
  });

  it("records a generic blocker when a Space read throws a non-error", async () => {
    vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return { groups: [{ did: FAMILY, handle: "g", displayName: "The Family" }] };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: { did: FAMILY, handle: "g", displayName: "The Family", description: "" },
          spaces: [
            {
              uri: `at:space/${FAMILY}/social.kinspaces.community/chat`,
              spaceType: "social.kinspaces.community",
            },
          ],
        };
      }
      throw "nope";
    });
    const inbox = await loadMessengerInbox(session());
    expect(inbox.blockers[0]).toMatch(/Could not watch The Family/);
  });
});
