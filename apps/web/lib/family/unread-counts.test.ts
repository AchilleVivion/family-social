import { describe, expect, it } from "vitest";
import {
  chatOpenedAt,
  countNoticesAfter,
  countUnreadMessages,
  emptyReadCursors,
  emptyUnreadSummary,
  isAfterOpen,
  isGroupChat,
  isGroupNotice,
  markChatOpened,
  markNotificationsOpened,
  summarizeUnread,
  unreadFromInboxItem,
} from "./unread-counts";
import type { InboxItem, NoticeItem } from "./types";

const invite: NoticeItem = {
  id: "invite:1",
  kind: "invite",
  title: "Cousins",
  preview: "Join",
  createdAt: "2026-12-28T12:00:00.000Z",
};

const contact: NoticeItem = {
  id: "contact:1",
  kind: "contact-request",
  title: "Priya",
  preview: "Hi",
  createdAt: "2026-12-28T12:01:00.000Z",
};

const moment: NoticeItem = {
  id: "moment:1",
  kind: "moment",
  title: "Priya",
  preview: "posted",
  createdAt: "2026-12-28T11:00:00.000Z",
};

const priya: InboxItem = {
  chatId: "contact:did:plc:priya",
  conversationName: "Priya",
  messageId: "m2",
  author: "Priya",
  preview: "Picnic",
  createdAt: "2026-12-28T12:05:00.000Z",
  mine: false,
};

const family: InboxItem = {
  chatId: "group:did:plc:family",
  conversationName: "The Family",
  messageId: "g2",
  author: "Priya",
  preview: "Dessert?",
  createdAt: "2026-12-28T12:06:00.000Z",
  mine: false,
};

describe("unread counts from last-opened times", () => {
  it("does not count history from before the first-visit baseline", () => {
    const cursors = emptyReadCursors("2026-12-28T13:00:00.000Z");
    expect(isAfterOpen("2026-12-26T09:12:00.000Z", cursors.baselineAt)).toBe(false);
    expect(
      summarizeUnread({
        cursors,
        notices: [invite, contact, moment],
        inbox: [
          { ...priya, createdAt: "2026-12-26T09:12:00.000Z" },
          { ...family, createdAt: "2026-12-26T09:12:00.000Z" },
        ],
      }),
    ).toEqual({ notifications: 0, messages: 0, groups: 0, chats: {} });
  });

  it("counts notices and messages received after the last open", () => {
    const cursors = {
      baselineAt: "2026-12-28T10:00:00.000Z",
      notificationsOpenedAt: "2026-12-28T11:30:00.000Z",
      chats: { "contact:did:plc:priya": "2026-12-28T12:00:00.000Z" },
    };
    const summary = summarizeUnread({
      cursors,
      notices: [invite, contact, moment],
      inbox: [priya, family],
    });
    expect(summary.notifications).toBe(2);
    expect(summary.chats["contact:did:plc:priya"]).toBe(1);
    expect(summary.chats["group:did:plc:family"]).toBe(1);
    expect(summary.messages).toBe(2);
    expect(summary.groups).toBe(1);
  });

  it("keeps unread group messages off the Groups count", () => {
    const summary = summarizeUnread({
      cursors: emptyReadCursors("2026-12-28T10:00:00.000Z"),
      notices: [],
      inbox: [family],
    });
    expect(summary.messages).toBe(1);
    expect(summary.chats[family.chatId]).toBe(1);
    expect(summary.groups).toBe(0);
  });

  it("uses cached thread messages when they carry timestamps", () => {
    expect(
      countUnreadMessages(
        [
          { createdAt: "2026-12-28T12:01:00.000Z", mine: false },
          { createdAt: "2026-12-28T12:02:00.000Z", mine: true },
          { createdAt: "2026-12-28T12:03:00.000Z", mine: false },
        ],
        "2026-12-28T12:00:00.000Z",
      ),
    ).toBe(2);
    const summary = summarizeUnread({
      cursors: emptyReadCursors("2026-12-28T12:00:00.000Z"),
      notices: [],
      inbox: [priya],
      threads: {
        "contact:did:plc:priya": [
          {
            id: "a",
            chatId: priya.chatId,
            author: "Priya",
            authorDid: "did:plc:priya",
            text: "one",
            when: "",
            mine: false,
            createdAt: "2026-12-28T12:01:00.000Z",
          },
          {
            id: "b",
            chatId: priya.chatId,
            author: "Priya",
            authorDid: "did:plc:priya",
            text: "two",
            when: "",
            mine: false,
            createdAt: "2026-12-28T12:02:00.000Z",
          },
        ],
      },
    });
    expect(summary.chats[priya.chatId]).toBe(2);
  });

  it("clears a chat or the notification list after it is opened", () => {
    const opened = markChatOpened(
      markNotificationsOpened(emptyReadCursors("2026-12-28T10:00:00.000Z"), "2026-12-28T12:10:00.000Z"),
      priya.chatId,
      "2026-12-28T12:10:00.000Z",
    );
    expect(chatOpenedAt(opened, priya.chatId)).toBe("2026-12-28T12:10:00.000Z");
    expect(
      summarizeUnread({
        cursors: opened,
        notices: [invite, contact],
        inbox: [priya, family],
        openChatId: family.chatId,
        chatOpen: true,
        notificationsOpen: true,
      }),
    ).toEqual({ notifications: 0, messages: 0, groups: 0, chats: {} });
  });

  it("ignores the member's own latest inbox message", () => {
    expect(unreadFromInboxItem({ ...priya, mine: true }, "2026-12-28T10:00:00.000Z")).toBe(0);
    expect(countNoticesAfter([invite, contact], "2026-12-28T12:00:30.000Z")).toBe(1);
    expect(isGroupNotice(invite)).toBe(true);
    expect(isGroupNotice(contact)).toBe(false);
    expect(isGroupChat(family.chatId)).toBe(true);
    expect(isGroupChat(priya.chatId)).toBe(false);
    expect(emptyUnreadSummary()).toEqual({
      notifications: 0,
      messages: 0,
      groups: 0,
      chats: {},
    });
  });
});
