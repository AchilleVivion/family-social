import type { MemberSession } from "@/lib/atproto/session";
import { getServiceAuthToken, pdsJson } from "@/lib/atproto/session";
import { authorName } from "./authors";
import {
  createMemberSpaceRecord,
  ensureGroupSpaces,
  listMembers,
  listSpaceRecords,
  loadMembershipGroups,
  requireMembership,
} from "./groups";
import {
  BSKY_CHAT_AUD,
  BSKY_CHAT_PROXY,
  GRAIN_CHAT_MESSAGE_COLLECTION,
  MESSENGER_MESSAGE_COLLECTION,
  contactChatId,
  groupChatId,
  parseChatId,
} from "./lexicons";
import { formatWhen, initialsFromName } from "./time";
import type { ChatMessage, Conversation, FamilyGroup, ThreadResponse } from "./types";

function messageText(value: Record<string, unknown>): string {
  if (typeof value.text === "string") return value.text;
  return "";
}

export function conversationsFromGroups(groups: FamilyGroup[]): Conversation[] {
  return groups.map((group) => ({
    id: groupChatId(group.did),
    kind: group.kind === "famileo" ? "famileo-group" : "messenger-group",
    name: group.name,
    handle: group.handle,
    groupDid: group.did,
  }));
}

export async function listContacts(
  session: MemberSession,
): Promise<{ conversations: Conversation[]; blockers: string[] }> {
  const conversations: Conversation[] = [];
  const blockers: string[] = [];
  const seen = new Set<string>();

  try {
    const follows = await pdsJson<{
      follows?: { did: string; handle: string; displayName?: string }[];
    }>(
      session,
      `/xrpc/app.bsky.graph.getFollows?actor=${encodeURIComponent(session.did)}&limit=100`,
    );
    for (const follow of follows.follows ?? []) {
      seen.add(follow.did);
      conversations.push({
        id: contactChatId(follow.did),
        kind: "contact",
        name: follow.displayName || follow.handle,
        handle: follow.handle,
        did: follow.did,
      });
    }
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Contacts from follows are unavailable: ${error.message}`
        : "Contacts from follows are unavailable.",
    );
  }

  if (session.scope.includes("transition:chat.bsky")) {
    try {
      const convos = await pdsJson<{
        convos?: {
          id: string;
          members?: { did: string; handle?: string; displayName?: string }[];
        }[];
      }>(session, "/xrpc/chat.bsky.convo.listConvos", {
        headers: { "atproto-proxy": BSKY_CHAT_PROXY },
      });
      for (const convo of convos.convos ?? []) {
        const other = convo.members?.find((member) => member.did !== session.did);
        if (!other || seen.has(other.did)) continue;
        seen.add(other.did);
        conversations.push({
          id: contactChatId(other.did),
          kind: "contact",
          name: other.displayName || other.handle || other.did,
          handle: other.handle,
          did: other.did,
        });
      }
    } catch (error) {
      blockers.push(
        error instanceof Error
          ? `Bluesky chat contacts are unavailable: ${error.message}`
          : "Bluesky chat contacts are unavailable.",
      );
    }
  } else {
    blockers.push(
      "Bluesky DMs need the transition:chat.bsky OAuth scope. Sign in again if chats are missing.",
    );
  }

  return { conversations, blockers };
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
  const ensured = await ensureGroupSpaces(session, group);
  const ready = ensured.group;
  if (!ready.messengerSpace) {
    return {
      messages: [],
      blockers:
        ensured.blockers.length > 0
          ? ensured.blockers
          : [
              `${ready.name} has no messenger Space. group-host 0.10.0 createSpace needs an admin group token.`,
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
    });
  }
  return { messages, blockers: ensured.blockers };
}

async function chatFetch<T>(
  session: MemberSession,
  method: string,
  params: Record<string, string> = {},
  body?: unknown,
): Promise<T> {
  const search = new URLSearchParams(params);
  const path = `/xrpc/${method}${search.size ? `?${search}` : ""}` as `/${string}`;
  try {
    return await pdsJson<T>(session, path, {
      method: body ? "POST" : "GET",
      headers: {
        "atproto-proxy": BSKY_CHAT_PROXY,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const token = await getServiceAuthToken(session, BSKY_CHAT_AUD, method);
    const url = `https://api.bsky.chat/xrpc/${method}${search.size ? `?${search}` : ""}`;
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await response.json()) as T & { message?: string; error?: string };
    if (!response.ok) {
      throw new Error(data.message || data.error || "Bluesky chat request failed.");
    }
    return data;
  }
}

async function loadContactThread(
  session: MemberSession,
  chatId: string,
  did: string,
): Promise<ThreadResponse> {
  if (!session.scope.includes("transition:chat.bsky")) {
    return {
      messages: [],
      blockers: [
        "Opening a contact chat needs Bluesky chat access (transition:chat.bsky) on the signed-in session.",
      ],
    };
  }
  try {
    const convo = await chatFetch<{ convo: { id: string } }>(
      session,
      "chat.bsky.convo.getConvoForMembers",
      { members: did },
    );
    const page = await chatFetch<{
      messages?: {
        id: string;
        text?: string;
        sentAt?: string;
        sender?: { did: string };
      }[];
    }>(session, "chat.bsky.convo.getMessages", { convoId: convo.convo.id, limit: "100" });
    const authors = new Map<string, string>();
    const messages: ChatMessage[] = [];
    for (const item of [...(page.messages ?? [])].reverse()) {
      const sender = item.sender?.did ?? "";
      messages.push({
        id: item.id,
        chatId,
        author: await authorName(sender, authors),
        authorDid: sender,
        text: item.text ?? "",
        when: formatWhen(item.sentAt),
        mine: sender === session.did,
      });
    }
    return { messages, blockers: [] };
  } catch (error) {
    return {
      messages: [],
      blockers: [
        error instanceof Error
          ? `Bluesky chat could not load this conversation: ${error.message}`
          : "Bluesky chat could not load this conversation.",
      ],
    };
  }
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

export async function sendChatMessage(
  session: MemberSession,
  chatId: string,
  text: string,
): Promise<void> {
  const parsed = parseChatId(chatId);
  if (!parsed) throw new Error("Unknown chat.");
  if (parsed.kind === "group") {
    await requireMembership(session, parsed.did);
    const groups = await loadMembershipGroups(session);
    const group = groups.find((item) => item.did === parsed.did);
    if (!group) throw new Error("You are not a member of that group.");
    const ensured = await ensureGroupSpaces(session, group);
    const ready = ensured.group;
    if (!ready.messengerSpace) {
      throw new Error(
        ensured.blockers[0] || "This group has no messenger Space.",
      );
    }
    await createMemberSpaceRecord(
      session,
      ready.messengerSpace,
      MESSENGER_MESSAGE_COLLECTION,
      { text, createdAt: new Date().toISOString() },
    );
    return;
  }

  const convo = await chatFetch<{ convo: { id: string } }>(
    session,
    "chat.bsky.convo.getConvoForMembers",
    { members: parsed.did },
  );
  await chatFetch(session, "chat.bsky.convo.sendMessage", {}, {
    convoId: convo.convo.id,
    message: { text },
  });
}

export async function listFamilyMembersAsContacts(
  session: MemberSession,
  groups: FamilyGroup[],
): Promise<Conversation[]> {
  const conversations: Conversation[] = [];
  const seen = new Set<string>([session.did]);
  for (const group of groups) {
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
