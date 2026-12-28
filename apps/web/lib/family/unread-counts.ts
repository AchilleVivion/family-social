import type { ChatMessage, InboxItem, NoticeItem } from "./types";

export type ReadCursors = {
  baselineAt: string;
  notificationsOpenedAt: string;
  chats: Record<string, string>;
};

export type UnreadSummary = {
  notifications: number;
  messages: number;
  groups: number;
  chats: Record<string, number>;
};

export function emptyReadCursors(now = ""): ReadCursors {
  return { baselineAt: now, notificationsOpenedAt: now, chats: {} };
}

export function emptyUnreadSummary(): UnreadSummary {
  return { notifications: 0, messages: 0, groups: 0, chats: {} };
}

export function chatOpenedAt(cursors: ReadCursors, chatId: string): string {
  return cursors.chats[chatId] || cursors.baselineAt;
}

export function isAfterOpen(createdAt: string | undefined, openedAt: string): boolean {
  return Boolean(createdAt && openedAt && createdAt > openedAt);
}

export function isGroupNotice(notice: Pick<NoticeItem, "kind">): boolean {
  return notice.kind === "invite" || notice.kind === "moment";
}

export function isGroupChat(chatId: string): boolean {
  return chatId.startsWith("group:");
}

export function countNoticesAfter(
  notices: NoticeItem[],
  openedAt: string,
  filter?: (notice: NoticeItem) => boolean,
): number {
  return notices.filter(
    (notice) => isAfterOpen(notice.createdAt, openedAt) && (!filter || filter(notice)),
  ).length;
}

export function countUnreadMessages(
  messages: Array<Pick<ChatMessage, "createdAt" | "mine">>,
  openedAt: string,
): number {
  return messages.filter((message) => !message.mine && isAfterOpen(message.createdAt, openedAt))
    .length;
}

export function unreadFromInboxItem(item: InboxItem, openedAt: string): number {
  if (item.mine || !isAfterOpen(item.createdAt, openedAt)) return 0;
  return 1;
}

export function summarizeUnread(opts: {
  cursors: ReadCursors;
  notices: NoticeItem[];
  inbox: InboxItem[];
  threads?: Record<string, ChatMessage[]>;
  openChatId?: string | null;
  chatOpen?: boolean;
  notificationsOpen?: boolean;
}): UnreadSummary {
  const chats: Record<string, number> = {};
  const seen = new Set<string>();

  for (const item of opts.inbox) {
    seen.add(item.chatId);
    if (opts.chatOpen && opts.openChatId === item.chatId) continue;
    const openedAt = chatOpenedAt(opts.cursors, item.chatId);
    const cached = opts.threads?.[item.chatId];
    const threadCount = cached?.some((message) => message.createdAt)
      ? countUnreadMessages(cached, openedAt)
      : 0;
    const count = Math.max(threadCount, unreadFromInboxItem(item, openedAt));
    if (count > 0) chats[item.chatId] = count;
  }

  for (const [chatId, messages] of Object.entries(opts.threads ?? {})) {
    if (seen.has(chatId)) continue;
    if (opts.chatOpen && opts.openChatId === chatId) continue;
    const count = countUnreadMessages(messages, chatOpenedAt(opts.cursors, chatId));
    if (count > 0) chats[chatId] = count;
  }

  const messages = Object.values(chats).reduce((sum, count) => sum + count, 0);
  const groupMessages = Object.entries(chats)
    .filter(([chatId]) => isGroupChat(chatId))
    .reduce((sum, [, count]) => sum + count, 0);
  const notifications = opts.notificationsOpen
    ? 0
    : countNoticesAfter(opts.notices, opts.cursors.notificationsOpenedAt);
  const groupNotices = opts.notificationsOpen
    ? 0
    : countNoticesAfter(opts.notices, opts.cursors.notificationsOpenedAt, isGroupNotice);

  return {
    notifications,
    messages,
    groups: groupNotices + groupMessages,
    chats,
  };
}

export function markNotificationsOpened(
  cursors: ReadCursors,
  openedAt = new Date().toISOString(),
): ReadCursors {
  return { ...cursors, notificationsOpenedAt: openedAt };
}

export function markChatOpened(
  cursors: ReadCursors,
  chatId: string,
  openedAt = new Date().toISOString(),
): ReadCursors {
  return { ...cursors, chats: { ...cursors.chats, [chatId]: openedAt } };
}
