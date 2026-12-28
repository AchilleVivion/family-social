import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./interactions", () => ({
  listPendingInvites: vi.fn(),
  listContactRequests: vi.fn(),
}));
vi.mock("./feed", () => ({
  loadFeed: vi.fn(),
}));
vi.mock("./contacts", () => ({
  syncAcceptedContactNotices: vi.fn(),
  syncSharedGroupContacts: vi.fn(),
}));
vi.mock("./contact-state", () => ({
  listAcceptedContactNotices: vi.fn(),
}));

import { loadFeed } from "./feed";
import { listAcceptedContactNotices } from "./contact-state";
import { syncAcceptedContactNotices, syncSharedGroupContacts } from "./contacts";
import { listContactRequests, listPendingInvites } from "./interactions";
import { loadNotifications } from "./notifications";

const session = { did: "did:plc:me" } as never;

describe("loadNotifications", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(syncAcceptedContactNotices).mockResolvedValue([]);
    vi.mocked(syncSharedGroupContacts).mockResolvedValue();
    vi.mocked(listAcceptedContactNotices).mockResolvedValue([]);
  });

  it("combines invites, contact requests, and recent moments", async () => {
    vi.mocked(listPendingInvites).mockResolvedValue([
      {
        groupDid: "did:plc:family",
        handle: "family.example",
        name: "The Family",
        message: "Join us",
        createdAt: "2026-12-26T10:00:00.000Z",
      },
    ]);
    vi.mocked(listContactRequests).mockResolvedValue([
      {
        groupDid: "did:plc:contact",
        handle: "dm-abcd.example",
        name: "Chat with Priya",
        message: "",
        createdAt: "2026-12-26T11:00:00.000Z",
      },
    ]);
    vi.mocked(loadFeed).mockResolvedValue({
      moments: [
        {
          id: "m1",
          groupDid: "did:plc:family",
          groupName: "The Family",
          author: "Priya",
          authorDid: "did:plc:priya",
          caption: "Hello",
          when: "now",
          photoUrl: null,
          photoLabel: "",
          createdAt: "2026-12-26T12:00:00.000Z",
          comments: [],
          reactions: [],
          viewerReaction: null,
        },
      ],
      blockers: ["feed slow"],
    });

    const data = await loadNotifications(session);
    expect(data.notices.map((item) => item.id)).toEqual([
      "moment:m1",
      "contact:did:plc:contact",
      "invite:did:plc:family",
    ]);
    expect(data.blockers).toEqual(["feed slow"]);
  });

  it("records blockers when each source fails", async () => {
    vi.mocked(listPendingInvites).mockRejectedValue(new Error("invites down"));
    vi.mocked(listContactRequests).mockRejectedValue("nope");
    vi.mocked(syncAcceptedContactNotices).mockRejectedValue(new Error("notices down"));
    vi.mocked(loadFeed).mockRejectedValue(new Error("feed down"));
    const data = await loadNotifications(session);
    expect(data.blockers).toEqual([
      "invites down",
      "Could not read contact requests.",
      "notices down",
      "feed down",
    ]);
  });

  it("includes an inviter notice after the other person accepts", async () => {
    vi.mocked(listPendingInvites).mockResolvedValue([]);
    vi.mocked(listContactRequests).mockResolvedValue([]);
    vi.mocked(syncAcceptedContactNotices).mockResolvedValue([
      {
        peerDid: "did:plc:them",
        peerHandle: "them.bsky.social",
        groupDid: "did:plc:chat",
        status: "accepted",
        createdAt: "2026-12-27T12:00:00.000Z",
      },
    ]);
    vi.mocked(loadFeed).mockResolvedValue({ moments: [], blockers: [] });
    const data = await loadNotifications(session);
    expect(data.notices).toEqual([
      expect.objectContaining({
        id: "contact-accepted:did:plc:them",
        kind: "contact-accepted",
        title: "them.bsky.social",
      }),
    ]);
  });

  it("does not notify a person about a moment they posted", async () => {
    vi.mocked(listPendingInvites).mockResolvedValue([]);
    vi.mocked(listContactRequests).mockResolvedValue([]);
    vi.mocked(loadFeed).mockResolvedValue({
      moments: [
        {
          id: "mine",
          groupDid: "did:plc:family",
          groupName: "The Family",
          author: "Me",
          authorDid: "did:plc:me",
          caption: "My photo",
          when: "now",
          photoUrl: null,
          photoLabel: "",
          createdAt: "2026-12-26T12:00:00.000Z",
          comments: [],
          reactions: [],
          viewerReaction: null,
        },
        {
          id: "theirs",
          groupDid: "did:plc:family",
          groupName: "The Family",
          author: "Priya",
          authorDid: "did:plc:priya",
          caption: "Hello",
          when: "now",
          photoUrl: null,
          photoLabel: "",
          createdAt: "2026-12-26T12:01:00.000Z",
          comments: [],
          reactions: [],
          viewerReaction: null,
        },
      ],
      blockers: [],
    });
    const data = await loadNotifications(session);
    expect(data.notices.map((item) => item.id)).toEqual(["moment:theirs"]);
  });
});
