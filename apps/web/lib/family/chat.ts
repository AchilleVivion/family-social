import type { MemberSession } from "@/lib/atproto/session";
import { authorName } from "./authors";
import { ensureContactChat } from "./contacts";
import { listDirectMessages, sendDirectMessage, type DirectChat } from "./direct-contacts";
import {
  createMemberSpaceRecord,
  ensureGroupSpaces,
  listMembers,
  listSpaceRecords,
  loadMembershipGroups,
  requireMembership,
} from "./groups";
import {
  GRAIN_CHAT_MESSAGE_COLLECTION,
  MESSENGER_MESSAGE_COLLECTION,
  contactChatId,
  groupChatId,
  isContactChatDescription,
  parseChatId,
} from "./lexicons";
import { formatWhen, initialsFromName } from "./time";
import type { ChatMessage, Conversation, FamilyGroup, ThreadResponse } from "./types";

function messageText(value: Record<string, unknown>): string {
  if (typeof value.text === "string") return value.text;
  return "";
}

export function conversationsFromGroups(groups: FamilyGroup[]): Conversation[] {
  return groups
    .filter((group) => !isContactChatDescription(group.description))
    .map((group) => ({
      id: groupChatId(group.did),
      kind: group.kind === "famileo" ? "famileo-group" : "messenger-group",
      name: group.name,
      handle: group.handle,
      groupDid: group.did,
      avatarUrl: group.avatarUrl,
      viewerIsAdmin: group.viewerIsAdmin,
    }));
}

async function loadGroupThread(
  session: MemberSession,
  chatId: string,
  groupDid: string,
): Promise<ThreadResponse> {
  await requireMembership(session, groupDid);
  const groups = await loadMembershipGroups(session);
  const group = groups.find((item) => item.did === groupDid);
  if (!group) {
    return { messages: [], blockers: ["You are not a member of that group."] };
  }
  return loadReadyGroupThread(session, chatId, group);
}

async function loadReadyGroupThread(
  session: MemberSession,
  chatId: string,
  group: FamilyGroup,
  extraBlockers: string[] = [],
): Promise<ThreadResponse> {
  const ensured = await ensureGroupSpaces(session, group);
  const ready = ensured.group;
  if (!ready.messengerSpace) {
    return {
      messages: [],
      blockers: [
        ...extraBlockers,
        ...(ensured.blockers.length > 0
          ? ensured.blockers
          : [
              `${ready.name} has no messenger Space. Creating it needs a group role with space.create.`,
            ]),
      ],
    };
  }

  const authors = new Map<string, string>();
  let records;
  try {
    records = [
      ...(await listSpaceRecords(
        session,
        ready.did,
        ready.messengerSpace,
        MESSENGER_MESSAGE_COLLECTION,
      )),
      ...(await listSpaceRecords(
        session,
        ready.did,
        ready.messengerSpace,
        GRAIN_CHAT_MESSAGE_COLLECTION,
      )),
    ];
  } catch (error) {
    return {
      messages: [],
      blockers: [
        ...extraBlockers,
        ...ensured.blockers,
        error instanceof Error
          ? `Could not read messages in ${ready.name}: ${error.message}`
          : `Could not read messages in ${ready.name}.`,
      ],
    };
  }
  const dated = records
    .map((record) => ({
      record,
      createdAt:
        typeof record.value?.createdAt === "string"
          ? record.value.createdAt
          : record.createdAt,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const messages: ChatMessage[] = [];
  for (const { record, createdAt } of dated) {
    const text = messageText(record.value ?? {});
    if (!text) continue;
    messages.push({
      id: record.uri,
      chatId,
      author: await authorName(record.repo, authors),
      authorDid: record.repo,
      text,
      when: formatWhen(createdAt),
      mine: record.repo === session.did,
      createdAt,
    });
  }
  return { messages, blockers: [...extraBlockers, ...ensured.blockers] };
}

async function loadDirectThread(
  session: MemberSession,
  chatId: string,
  chat: DirectChat,
): Promise<ThreadResponse> {
  const authors = new Map<string, string>([[session.did, session.handle]]);
  try {
    const records = await listDirectMessages(session, chat);
    const messages: ChatMessage[] = [];
    for (const record of records) {
      const createdAt = String(record.value.createdAt);
      messages.push({
        id: record.uri,
        chatId,
        author: await authorName(record.repo, authors),
        authorDid: record.repo,
        text: messageText(record.value),
        when: formatWhen(createdAt),
        mine: record.repo === session.did,
        createdAt,
      });
    }
    return { messages, blockers: [] };
  } catch (error) {
    return {
      messages: [],
      blockers: [
        error instanceof Error
          ? `Could not read messages in this contact chat: ${error.message}`
          : "Could not read messages in this contact chat.",
      ],
    };
  }
}

async function loadContactThread(
  session: MemberSession,
  chatId: string,
  did: string,
): Promise<ThreadResponse> {
  const contact = await ensureContactChat(session, did);
  if (contact.direct) return loadDirectThread(session, chatId, contact.direct);
  if (!contact.group) {
    return { messages: [], blockers: contact.blockers };
  }
  return loadReadyGroupThread(session, chatId, contact.group, contact.blockers);
}

export async function loadThread(
  session: MemberSession,
  chatId: string,
): Promise<ThreadResponse> {
  const parsed = parseChatId(chatId);
  if (!parsed) {
    return { messages: [], blockers: ["Unknown chat."] };
  }
  if (parsed.kind === "group") {
    return loadGroupThread(session, chatId, parsed.did);
  }
  return loadContactThread(session, chatId, parsed.did);
}

async function sendGroupMessage(
  session: MemberSession,
  group: FamilyGroup,
  text: string,
  extraBlockers: string[] = [],
): Promise<{ uri: string; cid: string }> {
  const ensured = await ensureGroupSpaces(session, group);
  const ready = ensured.group;
  if (!ready.messengerSpace) {
    throw new Error(
      extraBlockers[0] ||
        ensured.blockers[0] ||
        "This group has no messenger Space.",
    );
  }
  return createMemberSpaceRecord(
    session,
    ready.messengerSpace,
    MESSENGER_MESSAGE_COLLECTION,
    { text, createdAt: new Date().toISOString() },
  );
}

export async function sendChatMessage(
  session: MemberSession,
  chatId: string,
  text: string,
): Promise<{ uri: string; cid: string }> {
  const parsed = parseChatId(chatId);
  if (!parsed) throw new Error("Unknown chat.");
  if (parsed.kind === "group") {
    await requireMembership(session, parsed.did);
    const groups = await loadMembershipGroups(session);
    const group = groups.find((item) => item.did === parsed.did);
    if (!group) throw new Error("You are not a member of that group.");
    return sendGroupMessage(session, group, text);
  }

  const contact = await ensureContactChat(session, parsed.did);
  if (contact.direct) return sendDirectMessage(session, contact.direct, text);
  if (!contact.group) {
    throw new Error(
      contact.blockers[0] || "Could not open a messenger Space for this contact.",
    );
  }
  return sendGroupMessage(session, contact.group, text, contact.blockers);
}

export async function listFamilyMembersAsContacts(
  session: MemberSession,
  groups: FamilyGroup[],
): Promise<Conversation[]> {
  const conversations: Conversation[] = [];
  const seen = new Set<string>([session.did]);
  for (const group of groups) {
    if (isContactChatDescription(group.description)) continue;
    try {
      const members = await listMembers(session, group.did);
      for (const member of members) {
        if (seen.has(member.did)) continue;
        seen.add(member.did);
        conversations.push({
          id: contactChatId(member.did),
          kind: "contact",
          name: member.handle || member.did,
          handle: member.handle,
          did: member.did,
        });
      }
    } catch {
      // Membership lists stay hidden when the members Space cannot be read.
    }
  }
  return conversations;
}

export { initialsFromName };
