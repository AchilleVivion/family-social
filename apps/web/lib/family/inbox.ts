import type { MemberSession } from "@/lib/atproto/session";
import { authorName } from "./authors";
import { listOpenDirectChats } from "./contacts";
import { latestDirectMessage } from "./direct-contacts";
import { isSpaceMissing } from "./space-access";
import { listSpaceRecords, loadMembershipGroups } from "./groups";
import {
  GRAIN_CHAT_MESSAGE_COLLECTION,
  MESSENGER_MESSAGE_COLLECTION,
  contactChatId,
  contactChatPeer,
  groupChatId,
  isContactChatDescription,
} from "./lexicons";
import type { InboxItem, InboxResponse } from "./types";

const PREVIEW_LIMIT = 80;

export function previewText(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= PREVIEW_LIMIT) return compact;
  return `${compact.slice(0, PREVIEW_LIMIT - 1)}…`;
}

export function chatIdForGroup(
  group: { did: string; description: string },
  selfDid: string,
): string | null {
  const peer = contactChatPeer(group.description, selfDid);
  if (peer) return contactChatId(peer);
  if (isContactChatDescription(group.description)) return null;
  return groupChatId(group.did);
}

function recordText(value: Record<string, unknown> | undefined): string {
  return typeof value?.text === "string" ? value.text : "";
}

function recordCreatedAt(record: {
  createdAt: string;
  value?: Record<string, unknown>;
}): string {
  return typeof record.value?.createdAt === "string"
    ? record.value.createdAt
    : record.createdAt;
}

export async function loadMessengerInbox(
  session: MemberSession,
): Promise<InboxResponse> {
  const groups = await loadMembershipGroups(session);
  const authors = new Map<string, string>();
  const items: InboxItem[] = [];
  const blockers: string[] = [];

  const directChats = await listOpenDirectChats(session);
  const directIds = new Set(directChats.map((chat) => contactChatId(chat.peerDid)));
  const directItems = await Promise.all(
    directChats.map(async (chat): Promise<InboxItem | null> => {
      try {
        const latest = await latestDirectMessage(session, chat);
        if (!latest) return null;
        const name = await authorName(chat.peerDid, authors);
        return {
          chatId: contactChatId(chat.peerDid),
          conversationName: name,
          messageId: latest.uri,
          author: latest.repo === session.did ? session.handle : name,
          preview: previewText(recordText(latest.value)),
          createdAt: recordCreatedAt({ createdAt: "", value: latest.value }),
          mine: latest.repo === session.did,
        };
      } catch (error) {
        if (!isSpaceMissing(error)) {
          blockers.push(
            error instanceof Error
              ? `Could not watch a contact chat: ${error.message}`
              : "Could not watch a contact chat.",
          );
        }
        return null;
      }
    }),
  );
  for (const item of directItems) if (item) items.push(item);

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
      const records = [
        ...(await listSpaceRecords(
          session,
          group.did,
          group.messengerSpace,
          MESSENGER_MESSAGE_COLLECTION,
        )),
        ...(await listSpaceRecords(
          session,
          group.did,
          group.messengerSpace,
          GRAIN_CHAT_MESSAGE_COLLECTION,
        )),
      ];
      const dated = records
        .map((record) => ({
          record,
          createdAt: recordCreatedAt(record),
          text: recordText(record.value),
        }))
        .filter((item) => item.text)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const latest = dated.at(-1);
      if (!latest) continue;
      items.push({
        chatId,
        conversationName: group.name,
        messageId: latest.record.uri,
        author: await authorName(latest.record.repo, authors),
        preview: previewText(latest.text),
        createdAt: latest.createdAt,
        mine: latest.record.repo === session.did,
      });
    } catch (error) {
      blockers.push(
        error instanceof Error
          ? `Could not watch ${group.name}: ${error.message}`
          : `Could not watch ${group.name}.`,
      );
    }
  }

  return { items, blockers };
}

export function newInboxEvents(
  previous: Map<string, string>,
  items: InboxItem[],
): InboxItem[] {
  return items.filter((item) => previous.get(item.chatId) !== item.messageId);
}

export function inboxCursor(items: InboxItem[]): Map<string, string> {
  return new Map(items.map((item) => [item.chatId, item.messageId]));
}
