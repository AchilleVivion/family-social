import { createHash } from "node:crypto";
import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { CONVERSATION_PREF_COLLECTION } from "./lexicons";
import type { ConversationPref } from "./types";

type PrefRecord = {
  uri: string;
  value?: {
    chatId?: string;
    name?: string;
    icon?: string;
  };
};

export function conversationPrefKey(chatId: string): string {
  return createHash("sha256").update(chatId).digest("hex").slice(0, 24);
}

export async function listConversationPrefs(
  session: MemberSession,
): Promise<ConversationPref[]> {
  const prefs: ConversationPref[] = [];
  let cursor: string | undefined;
  do {
    const params = new URLSearchParams({
      repo: session.did,
      collection: CONVERSATION_PREF_COLLECTION,
      limit: "100",
    });
    if (cursor) params.set("cursor", cursor);
    const page = await pdsJson<{ records?: PrefRecord[]; cursor?: string }>(
      session,
      `/xrpc/com.atproto.repo.listRecords?${params.toString()}`,
    );
    for (const record of page.records ?? []) {
      const chatId = record.value?.chatId?.trim();
      if (!chatId) continue;
      prefs.push({
        chatId,
        name: record.value?.name?.trim() || undefined,
        icon: record.value?.icon?.trim() || undefined,
      });
    }
    cursor = page.cursor;
  } while (cursor);
  return prefs;
}

export async function saveConversationPref(
  session: MemberSession,
  pref: ConversationPref,
): Promise<void> {
  const chatId = pref.chatId.trim();
  if (!chatId) throw new Error("Choose a conversation.");
  await pdsJson(session, "/xrpc/com.atproto.repo.putRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      repo: session.did,
      collection: CONVERSATION_PREF_COLLECTION,
      rkey: conversationPrefKey(chatId),
      record: {
        $type: CONVERSATION_PREF_COLLECTION,
        chatId,
        name: pref.name?.trim() || "",
        icon: pref.icon?.trim() || "",
        updatedAt: new Date().toISOString(),
      },
    }),
  });
}

export function applyConversationPrefs<T extends { id: string; name: string; icon?: string }>(
  conversations: T[],
  prefs: ConversationPref[],
): T[] {
  const byChat = new Map(prefs.map((pref) => [pref.chatId, pref]));
  return conversations.map((conversation) => {
    const pref = byChat.get(conversation.id);
    if (!pref) return conversation;
    return {
      ...conversation,
      name: pref.name || conversation.name,
      icon: pref.icon || conversation.icon,
    };
  });
}
