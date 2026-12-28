import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./read-state", () => ({
  ensureReadCursors: vi.fn(),
  markChatRead: vi.fn(),
  markNotificationsRead: vi.fn(),
}));
vi.mock("./notifications", () => ({
  loadNotifications: vi.fn(),
}));
vi.mock("./groups", () => ({
  loadMembershipGroups: vi.fn(),
  listSpaceRecords: vi.fn(),
}));
vi.mock("./contacts", () => ({
  listOpenDirectChats: vi.fn(),
}));
vi.mock("./direct-contacts", () => ({
  listDirectMessages: vi.fn(),
}));
vi.mock("./inbox", () => ({
  chatIdForGroup: vi.fn((group: { did: string }) => `group:${group.did}`),
  loadMessengerInbox: vi.fn(),
}));
vi.mock("./space-access", () => ({
  isSpaceMissing: vi.fn(() => false),
}));

import { listOpenDirectChats } from "./contacts";
import { listDirectMessages } from "./direct-contacts";
import { listSpaceRecords, loadMembershipGroups } from "./groups";
import { loadMessengerInbox } from "./inbox";
import { loadNotifications } from "./notifications";
import { ensureReadCursors, markChatRead, markNotificationsRead } from "./read-state";
import { isSpaceMissing } from "./space-access";
import { loadReadState, saveReadOpen } from "./unread";

const session = { did: "did:plc:me" } as never;
const cursors = {
  baselineAt: "2026-12-28T10:00:00.000Z",
  notificationsOpenedAt: "2026-12-28T10:00:00.000Z",
  chats: {},
};

describe("loadReadState", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(ensureReadCursors).mockResolvedValue(cursors);
    vi.mocked(loadNotifications).mockResolvedValue({
      invites: [],
      contactRequests: [],
      notices: [
        {
          id: "invite:1",
          kind: "invite",
          title: "Cousins",
          preview: "Join",
          createdAt: "2026-12-28T11:00:00.000Z",
        },
      ],
      blockers: [],
    });
    vi.mocked(loadMembershipGroups).mockResolvedValue([
      {
        did: "did:plc:family",
        handle: "family",
        name: "The Family",
        description: "",
        memberCount: 2,
        kind: "famileo",
        momentsSpace: null,
        messengerSpace: "at:space/family/chat",
      },
      {
        did: "did:plc:empty",
        handle: "empty",
        name: "Empty",
        description: "",
        memberCount: 1,
        kind: "messenger-only",
        momentsSpace: null,
        messengerSpace: null,
      },
    ]);
    vi.mocked(listOpenDirectChats).mockResolvedValue([
      { peerDid: "did:plc:priya", space: "at:space/priya" },
    ]);
    vi.mocked(listSpaceRecords).mockResolvedValue([
      {
        uri: "at://g1",
        cid: "cid",
        repo: "did:plc:priya",
        createdAt: "2026-12-28T11:05:00.000Z",
        value: { text: "Dessert?", createdAt: "2026-12-28T11:05:00.000Z" },
      },
      {
        uri: "at://g0",
        cid: "cid",
        repo: "did:plc:priya",
        createdAt: "2026-12-28T11:04:00.000Z",
        value: { text: "" },
      },
    ]);
    vi.mocked(listDirectMessages).mockResolvedValue([
      {
        uri: "at://c1",
        repo: "did:plc:priya",
        collection: "social.familysocial.contact.message",
        rkey: "1",
        cid: "cid",
        value: { text: "Picnic", createdAt: "2026-12-28T11:06:00.000Z" },
      },
      {
        uri: "at://c2",
        repo: "did:plc:me",
        collection: "social.familysocial.contact.message",
        rkey: "2",
        cid: "cid",
        value: { text: "On it", createdAt: "2026-12-28T11:07:00.000Z" },
      },
    ]);
  });

  it("counts unread notifications and messages after the stored timestamps", async () => {
    const data = await loadReadState(session);
    expect(data.unread.notifications).toBe(1);
    expect(data.unread.chats["group:did:plc:family"]).toBe(2);
    expect(data.unread.chats["contact:did:plc:priya"]).toBe(1);
    expect(data.unread.messages).toBe(3);
    expect(data.unread.groups).toBe(1);
  });

  it("falls back to the inbox when thread listing fails", async () => {
    vi.mocked(loadMembershipGroups).mockRejectedValue(new Error("groups down"));
    vi.mocked(loadMessengerInbox).mockResolvedValue({
      items: [
        {
          chatId: "contact:did:plc:priya",
          conversationName: "Priya",
          messageId: "m1",
          author: "Priya",
          preview: "Hi",
          createdAt: "2026-12-28T11:06:00.000Z",
          mine: false,
        },
      ],
      blockers: ["inbox slow"],
    });
    const data = await loadReadState(session);
    expect(data.unread.messages).toBe(1);
    expect(data.blockers).toEqual(["groups down", "inbox slow"]);
  });

  it("records blockers from notifications and missing chats", async () => {
    vi.mocked(loadNotifications).mockRejectedValue(new Error("notices down"));
    vi.mocked(listDirectMessages).mockRejectedValue(new Error("space gone"));
    vi.mocked(isSpaceMissing).mockReturnValue(false);
    vi.mocked(listSpaceRecords).mockRejectedValue("nope");
    const data = await loadReadState(session);
    expect(data.blockers[0]).toBe("notices down");
    expect(data.blockers.some((item) => /contact chat|The Family|count/.test(item))).toBe(true);
  });

  it("keeps notification counts when message listing and inbox both fail", async () => {
    vi.mocked(loadMembershipGroups).mockRejectedValue("nope");
    vi.mocked(loadMessengerInbox).mockRejectedValue(new Error("inbox down"));
    vi.mocked(loadNotifications).mockRejectedValue("nope");
    const data = await loadReadState(session);
    expect(data.unread.notifications).toBe(0);
    expect(data.blockers).toEqual([
      "Could not read notifications.",
      "Could not count messages.",
    ]);
  });

  it("skips a missing contact Space without a blocker", async () => {
    vi.mocked(listDirectMessages).mockRejectedValue(new Error("missing"));
    vi.mocked(isSpaceMissing).mockReturnValue(true);
    const data = await loadReadState(session);
    expect(data.unread.chats["contact:did:plc:priya"]).toBeUndefined();
    expect(data.blockers).toEqual([]);
  });

  it("ignores a contact timestamp that is not a string", async () => {
    vi.mocked(listDirectMessages).mockResolvedValue([
      {
        uri: "at://c-bad",
        repo: "did:plc:priya",
        collection: "social.familysocial.contact.message",
        rkey: "bad",
        cid: "cid",
        value: { text: "Picnic", createdAt: { iso: "2026-12-28T11:06:00.000Z" } },
      },
    ]);
    const data = await loadReadState(session);
    expect(data.unread.chats["contact:did:plc:priya"]).toBeUndefined();
  });

  it("saves notification and chat opens", async () => {
    vi.mocked(markNotificationsRead).mockResolvedValue({
      ...cursors,
      notificationsOpenedAt: "2026-12-28T12:00:00.000Z",
    });
    vi.mocked(markChatRead).mockResolvedValue({
      ...cursors,
      chats: { "group:did:plc:family": "2026-12-28T12:00:00.000Z" },
    });
    await saveReadOpen(session, { target: "notifications" });
    await saveReadOpen(session, { target: "chat", chatId: "group:did:plc:family" });
    await expect(saveReadOpen(session, { target: "other" })).rejects.toThrow(/notifications/);
    expect(markNotificationsRead).toHaveBeenCalled();
    expect(markChatRead).toHaveBeenCalled();
  });
});
