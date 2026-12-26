import { describe, expect, it } from "vitest";
import {
  appendIncomingMessage,
  applyInboxSnapshot,
  applyNoticeSnapshot,
  sortConversationsByLastMessage,
  clearUnread,
  emptyThread,
  isStaleThreadResponse,
  markMessageStatus,
  mergeServerThread,
  optimisticMessage,
  messagesForChat,
  rememberThread,
  threadNeedsLoad,
  visibleThread,
} from "./messenger-state";
import type { ChatMessage, InboxItem } from "./types";

const family: ChatMessage = {
  id: "fam-1",
  chatId: "group:family",
  author: "Priya",
  authorDid: "did:plc:priya",
  text: "Dessert?",
  when: "09:12",
  mine: false,
};

const cousins: ChatMessage = {
  id: "cou-1",
  chatId: "group:cousins",
  author: "Sam",
  authorDid: "did:plc:sam",
  text: "Movie night?",
  when: "10:00",
  mine: false,
};

const priyaItem: InboxItem = {
  chatId: "contact:priya",
  conversationName: "Priya",
  messageId: "m2",
  author: "Priya",
  preview: "Can you send the picnic photos?",
  createdAt: "2026-12-26T12:00:00.000Z",
  mine: false,
};

describe("messenger cache and stale feed", () => {
  it("shows cached messages for the open conversation only", () => {
    const cache = rememberThread({}, "group:family", {
      messages: [family],
      blockers: [],
    });
    expect(visibleThread(cache, "group:family", true).messages).toEqual([family]);
    expect(visibleThread(cache, "group:cousins", true)).toEqual(emptyThread());
    expect(visibleThread(cache, "group:family", false)).toEqual(emptyThread());
  });

  it("never shows another conversation's messages from a mismatched cache entry", () => {
    const cache = rememberThread({}, "group:cousins", {
      messages: [family, cousins],
      blockers: [],
    });
    expect(visibleThread(cache, "group:cousins", true).messages).toEqual([cousins]);
    expect(messagesForChat([family, cousins], "group:family")).toEqual([family]);
  });

  it("asks for a loading placeholder only for the open uncached conversation", () => {
    const cache = rememberThread({}, "group:family", {
      messages: [family],
      blockers: [],
    });
    expect(threadNeedsLoad(cache, "group:family", true, null)).toBe(false);
    expect(threadNeedsLoad(cache, "group:cousins", true, "group:cousins")).toBe(true);
    expect(threadNeedsLoad(cache, "group:cousins", true, null)).toBe(true);
    expect(threadNeedsLoad(cache, "group:cousins", false, "group:cousins")).toBe(false);
    expect(threadNeedsLoad(cache, "group:family", true, "group:cousins")).toBe(false);
  });

  it("treats a late response for another conversation as stale", () => {
    expect(isStaleThreadResponse("group:family", "group:cousins", true)).toBe(true);
    expect(isStaleThreadResponse("group:family", "group:family", false)).toBe(true);
    expect(isStaleThreadResponse("group:family", "group:family", true)).toBe(false);
  });
});

describe("unread counts and toasts", () => {
  it("does not count the first snapshot as unread", () => {
    const first = applyInboxSnapshot({
      items: [priyaItem],
      seen: {},
      unread: {},
      primed: false,
      openChatId: null,
      chatOpen: false,
    });
    expect(first.unread).toEqual({});
    expect(first.incoming).toEqual([]);
    expect(first.primed).toBe(true);
  });

  it("increments unread and reports a preview when another chat gets a message", () => {
    const next = applyInboxSnapshot({
      items: [priyaItem],
      seen: { "contact:priya": "m1" },
      unread: {},
      primed: true,
      openChatId: "group:cousins",
      chatOpen: true,
    });
    expect(next.unread["contact:priya"]).toBe(1);
    expect(next.incoming[0]?.preview).toMatch(/picnic/);
  });

  it("does not count a message in the open conversation or the user's own send", () => {
    const viewing = applyInboxSnapshot({
      items: [priyaItem],
      seen: { "contact:priya": "m1" },
      unread: {},
      primed: true,
      openChatId: "contact:priya",
      chatOpen: true,
    });
    expect(viewing.unread).toEqual({});
    const mine = applyInboxSnapshot({
      items: [{ ...priyaItem, mine: true, messageId: "m3" }],
      seen: { "contact:priya": "m2" },
      unread: {},
      primed: true,
      openChatId: null,
      chatOpen: false,
    });
    expect(mine.incoming).toEqual([]);
  });

  it("clears unread when the conversation is opened", () => {
    expect(clearUnread({ "contact:priya": 2, "group:family": 1 }, "contact:priya")).toEqual({
      "group:family": 1,
    });
    expect(clearUnread({}, "contact:priya")).toEqual({});
  });
});

describe("optimistic send", () => {
  it("adds a sending bubble immediately and can mark sent or failed", () => {
    const local = optimisticMessage({
      localId: "local-1",
      chatId: "group:family",
      author: "alex",
      authorDid: "did:plc:me",
      text: "See you at lunch.",
    });
    expect(local.status).toBe("sending");
    expect(markMessageStatus([local], "local-1", "sent", "at:space/msg")[0]).toMatchObject({
      id: "at:space/msg",
      status: "sent",
    });
    expect(markMessageStatus([local], "local-1", "failed")[0]?.status).toBe("failed");
  });

  it("keeps a failed or in-flight bubble when the server thread reloads", () => {
    const sending = optimisticMessage({
      localId: "local-1",
      chatId: "group:family",
      author: "alex",
      authorDid: "did:plc:me",
      text: "See you at lunch.",
    });
    const merged = mergeServerThread([family], [sending]);
    expect(merged.map((item) => item.id)).toEqual(["fam-1", "local-1"]);
    const sent = { ...sending, id: "at:space/msg", status: "sent" as const };
    expect(
      mergeServerThread(
        [{ ...family, id: "at:space/msg", mine: true, text: "See you at lunch.", authorDid: "did:plc:me" }],
        [sent],
      ).map((item) => item.id),
    ).toEqual(["at:space/msg"]);
    expect(mergeServerThread([family], [family]).map((item) => item.id)).toEqual(["fam-1"]);
    expect(
      mergeServerThread([family], [{ ...family, id: "stale-local" }]).map((item) => item.id),
    ).toEqual(["fam-1"]);
    const pendingSent = {
      ...family,
      id: "local-sent",
      mine: true,
      text: "See you at lunch.",
      authorDid: "did:plc:me",
      status: "sent" as const,
    };
    expect(
      mergeServerThread(
        [{ ...pendingSent, id: "at:space/msg", status: undefined }],
        [pendingSent],
      ).map((item) => item.id),
    ).toEqual(["at:space/msg"]);
    expect(mergeServerThread([family], [pendingSent]).map((item) => item.id)).toEqual([
      "fam-1",
      "local-sent",
    ]);
  });

  it("appends a live incoming message once", () => {
    const thread = { messages: [family], blockers: [] };
    const incoming = { ...cousins, chatId: "group:family", id: "fam-2" };
    expect(appendIncomingMessage(thread, incoming).messages).toHaveLength(2);
    expect(appendIncomingMessage(thread, family).messages).toHaveLength(1);
  });

  it("sorts conversations by the latest message, newest first", () => {
    expect(
      sortConversationsByLastMessage(
        [
          { id: "a", name: "A", lastMessageAt: "2026-12-26T08:00:00.000Z" },
          { id: "b", name: "B", lastMessageAt: "2026-12-26T11:00:00.000Z" },
          { id: "c", name: "C" },
        ],
        { a: "2026-12-26T12:00:00.000Z" },
      ).map((item) => item.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("reports new notices after the first snapshot", () => {
    const first = applyNoticeSnapshot({ ids: ["invite:1"], seen: {}, primed: false });
    expect(first.incoming).toEqual([]);
    const next = applyNoticeSnapshot({
      ids: ["invite:1", "contact:2"],
      seen: first.seen,
      primed: first.primed,
    });
    expect(next.incoming).toEqual(["contact:2"]);
  });
});
