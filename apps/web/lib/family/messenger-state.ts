import type { ChatMessage, InboxItem, ThreadResponse } from "./types";

export type ThreadCache = Record<string, ThreadResponse>;
export type UnreadCounts = Record<string, number>;
export type SeenMessages = Record<string, string>;

export function emptyThread(): ThreadResponse {
  return { messages: [], blockers: [] };
}

export function messagesForChat(
  messages: ChatMessage[],
  chatId: string,
): ChatMessage[] {
  return messages.filter((message) => message.chatId === chatId);
}

export function visibleThread(
  cache: ThreadCache,
  chatId: string | null,
  chatOpen: boolean,
): ThreadResponse {
  if (!chatOpen || !chatId) return emptyThread();
  const cached = cache[chatId];
  if (!cached) return emptyThread();
  return {
    messages: messagesForChat(cached.messages, chatId),
    blockers: cached.blockers,
  };
}

export function threadNeedsLoad(
  cache: ThreadCache,
  chatId: string | null,
  chatOpen: boolean,
  loadingChatId: string | null,
): boolean {
  if (!chatOpen || !chatId) return false;
  if (visibleThread(cache, chatId, chatOpen).messages.length > 0) return false;
  return loadingChatId === chatId || cache[chatId] == null;
}

export function rememberThread(
  cache: ThreadCache,
  chatId: string,
  thread: ThreadResponse,
): ThreadCache {
  return { ...cache, [chatId]: thread };
}

export function isStaleThreadResponse(
  requestedChatId: string,
  activeChatId: string | null,
  chatOpen: boolean,
): boolean {
  return !chatOpen || activeChatId !== requestedChatId;
}

export function applyInboxSnapshot(opts: {
  items: InboxItem[];
  seen: SeenMessages;
  unread: UnreadCounts;
  primed: boolean;
  openChatId: string | null;
  chatOpen: boolean;
}): {
  seen: SeenMessages;
  unread: UnreadCounts;
  primed: boolean;
  incoming: InboxItem[];
} {
  const seen = { ...opts.seen };
  const unread = { ...opts.unread };
  const incoming: InboxItem[] = [];

  for (const item of opts.items) {
    const previous = seen[item.chatId];
    seen[item.chatId] = item.messageId;
    if (!opts.primed || previous === item.messageId) continue;
    if (item.mine) continue;
    const viewing = opts.chatOpen && opts.openChatId === item.chatId;
    if (viewing) continue;
    unread[item.chatId] = (unread[item.chatId] ?? 0) + 1;
    incoming.push(item);
  }

  return { seen, unread, primed: true, incoming };
}

export function clearUnread(unread: UnreadCounts, chatId: string): UnreadCounts {
  if (!unread[chatId]) return unread;
  const next = { ...unread };
  delete next[chatId];
  return next;
}

export function optimisticMessage(opts: {
  localId: string;
  chatId: string;
  author: string;
  authorDid: string;
  text: string;
}): ChatMessage {
  return {
    id: opts.localId,
    chatId: opts.chatId,
    author: opts.author,
    authorDid: opts.authorDid,
    text: opts.text,
    when: "Now",
    mine: true,
    createdAt: new Date().toISOString(),
    status: "sending",
  };
}

export function markMessageStatus(
  messages: ChatMessage[],
  id: string,
  status: ChatMessage["status"],
  nextId?: string,
): ChatMessage[] {
  return messages.map((message) =>
    message.id === id
      ? { ...message, id: nextId ?? message.id, status }
      : message,
  );
}

export function mergeServerThread(
  server: ChatMessage[],
  local: ChatMessage[],
): ChatMessage[] {
  const serverIds = new Set(server.map((message) => message.id));
  const pending = local.filter((message) => {
    if (!message.status || message.status === "sent") {
      if (serverIds.has(message.id)) return false;
      return Boolean(
        message.status === "sent" &&
          !server.some(
            (item) => item.mine && item.text === message.text && item.authorDid === message.authorDid,
          ),
      );
    }
    return true;
  });
  return [...server, ...pending];
}

export function appendIncomingMessage(
  thread: ThreadResponse,
  message: ChatMessage,
): ThreadResponse {
  if (thread.messages.some((item) => item.id === message.id)) return thread;
  return { ...thread, messages: [...thread.messages, message] };
}
