import type { MemberSession } from "@/lib/atproto/session";
import { listOpenDirectChats } from "./contacts";
import { listDirectMessages } from "./direct-contacts";
import { listSpaceRecords, loadMembershipGroups } from "./groups";
import { chatIdForGroup, loadMessengerInbox } from "./inbox";
import {
  GRAIN_CHAT_MESSAGE_COLLECTION,
  MESSENGER_MESSAGE_COLLECTION,
  contactChatId,
} from "./lexicons";
import { loadNotifications } from "./notifications";
import { ensureReadCursors, markChatRead, markNotificationsRead } from "./read-state";
import { isSpaceMissing } from "./space-access";
import type { ChatMessage, NoticeItem } from "./types";
import {
  chatOpenedAt,
  countNoticesAfter,
  countUnreadMessages,
  isGroupChat,
  isGroupNotice,
  summarizeUnread,
  type ReadCursors,
  type UnreadSummary,
} from "./unread-counts";

export type ReadStateResponse = {
  cursors: ReadCursors;
  unread: UnreadSummary;
  blockers: string[];
};

function recordCreatedAt(record: {
  createdAt: string;
  value?: Record<string, unknown>;
}): string {
  return typeof record.value?.createdAt === "string"
    ? record.value.createdAt
    : record.createdAt;
}

function recordText(value: Record<string, unknown> | undefined): string {
  return typeof value?.text === "string" ? value.text : "";
}

async function groupChatMessages(
  session: MemberSession,
  groupDid: string,
  messengerSpace: string,
  chatId: string,
): Promise<ChatMessage[]> {
  const records = [
    ...(await listSpaceRecords(session, groupDid, messengerSpace, MESSENGER_MESSAGE_COLLECTION)),
    ...(await listSpaceRecords(session, groupDid, messengerSpace, GRAIN_CHAT_MESSAGE_COLLECTION)),
  ];
  return records
    .filter((record) => recordText(record.value))
    .map((record) => ({
      id: record.uri,
      chatId,
      author: "",
      authorDid: record.repo,
      text: recordText(record.value),
      when: "",
      mine: record.repo === session.did,
      createdAt: recordCreatedAt(record),
    }));
}

async function contactChatMessages(
  session: MemberSession,
  chat: { peerDid: string; space: string },
): Promise<ChatMessage[]> {
  const records = await listDirectMessages(session, chat);
  const chatId = contactChatId(chat.peerDid);
  return records.map((record) => ({
    id: record.uri,
    chatId,
    author: "",
    authorDid: record.repo,
    text: recordText(record.value),
    when: "",
    mine: record.repo === session.did,
    createdAt: typeof record.value.createdAt === "string" ? record.value.createdAt : "",
  }));
}

async function loadChatMessages(
  session: MemberSession,
): Promise<{ threads: Record<string, ChatMessage[]>; blockers: string[] }> {
  const threads: Record<string, ChatMessage[]> = {};
  const blockers: string[] = [];
  const groups = await loadMembershipGroups(session);
  const directChats = await listOpenDirectChats(session);
  const directIds = new Set(directChats.map((chat) => contactChatId(chat.peerDid)));

  await Promise.all(
    directChats.map(async (chat) => {
      try {
        threads[contactChatId(chat.peerDid)] = await contactChatMessages(session, chat);
      } catch (error) {
        if (!isSpaceMissing(error)) {
          blockers.push(
            error instanceof Error
              ? `Could not count a contact chat: ${error.message}`
              : "Could not count a contact chat.",
          );
        }
      }
    }),
  );

  for (const group of groups) {
    const chatId = chatIdForGroup(group, session.did);
    if (
      !chatId ||
      !group.messengerSpace ||
      directIds.has(chatId) ||
      chatId.startsWith("contact:")
    ) {
      continue;
    }
    try {
      threads[chatId] = await groupChatMessages(
        session,
        group.did,
        group.messengerSpace,
        chatId,
      );
    } catch (error) {
      blockers.push(
        error instanceof Error
          ? `Could not count ${group.name}: ${error.message}`
          : `Could not count ${group.name}.`,
      );
    }
  }

  return { threads, blockers };
}

export async function loadReadState(session: MemberSession): Promise<ReadStateResponse> {
  const cursors = await ensureReadCursors(session);
  const blockers: string[] = [];
  let notices: NoticeItem[] = [];
  try {
    const notifications = await loadNotifications(session);
    notices = notifications.notices;
    blockers.push(...notifications.blockers);
  } catch (error) {
    blockers.push(
      error instanceof Error ? error.message : "Could not read notifications.",
    );
  }

  let threads: Record<string, ChatMessage[]> = {};
  try {
    const loaded = await loadChatMessages(session);
    threads = loaded.threads;
    blockers.push(...loaded.blockers);
  } catch (error) {
    blockers.push(error instanceof Error ? error.message : "Could not count messages.");
    try {
      const inbox = await loadMessengerInbox(session);
      const unread = summarizeUnread({
        cursors,
        notices,
        inbox: inbox.items,
      });
      return { cursors, unread, blockers: [...blockers, ...inbox.blockers] };
    } catch {
      // Keep going with notification counts only.
    }
  }

  return {
    cursors,
    unread: summarizeUnread({ cursors, notices, inbox: [], threads }),
    blockers,
  };
}

export async function saveReadOpen(
  session: MemberSession,
  input: { target?: string; chatId?: string; openedAt?: string },
): Promise<ReadStateResponse> {
  const openedAt = input.openedAt?.trim() || new Date().toISOString();
  if (input.target === "notifications") {
    await markNotificationsRead(session, openedAt);
  } else if (input.target === "chat") {
    await markChatRead(session, input.chatId ?? "", openedAt);
  } else {
    throw new Error("Choose notifications or a conversation.");
  }
  return loadReadState(session);
}

export {
  chatOpenedAt,
  countNoticesAfter,
  countUnreadMessages,
  isGroupChat,
  isGroupNotice,
};
