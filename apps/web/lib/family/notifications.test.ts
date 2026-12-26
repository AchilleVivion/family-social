import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./interactions", () => ({
  listPendingInvites: vi.fn(),
  listContactRequests: vi.fn(),
}));
vi.mock("./feed", () => ({
  loadFeed: vi.fn(),
}));

import { loadFeed } from "./feed";
import { listContactRequests, listPendingInvites } from "./interactions";
import { loadNotifications } from "./notifications";

const session = { did: "did:plc:me" } as never;

describe("loadNotifications", () => {
  beforeEach(() => {
    vi.resetAllMocks();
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
    vi.mocked(loadFeed).mockRejectedValue(new Error("feed down"));
    const data = await loadNotifications(session);
    expect(data.blockers).toEqual([
      "invites down",
      "Could not read contact requests.",
      "feed down",
    ]);
  });
});
