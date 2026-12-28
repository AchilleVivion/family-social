import { createHash } from "node:crypto";
import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { READ_STATE_COLLECTION, parseChatId } from "./lexicons";
import type { ReadCursors } from "./unread-counts";

const BASELINE_KEY = "baseline";
const NOTIFICATIONS_KEY = "notifications";

type ReadRecord = {
  uri: string;
  rkey?: string;
  value?: {
    target?: string;
    chatId?: string;
    openedAt?: string;
  };
};

export function readStateKey(target: string): string {
  if (target === BASELINE_KEY || target === NOTIFICATIONS_KEY) return target;
  return createHash("sha256").update(target).digest("hex").slice(0, 24);
}

function recordTarget(record: ReadRecord): string {
  return record.value?.target?.trim() || record.value?.chatId?.trim() || "";
}

export async function listReadCursors(session: MemberSession): Promise<Partial<ReadCursors>> {
  const chats: Record<string, string> = {};
  let baselineAt: string | undefined;
  let notificationsOpenedAt: string | undefined;
  let cursor: string | undefined;
  do {
    const params = new URLSearchParams({
      repo: session.did,
      collection: READ_STATE_COLLECTION,
      limit: "100",
    });
    if (cursor) params.set("cursor", cursor);
    const page = await pdsJson<{ records?: ReadRecord[]; cursor?: string }>(
      session,
      `/xrpc/com.atproto.repo.listRecords?${params.toString()}`,
    );
    for (const record of page.records ?? []) {
      const openedAt = record.value?.openedAt?.trim();
      if (!openedAt) continue;
      const target = recordTarget(record);
      if (target === BASELINE_KEY) baselineAt = openedAt;
      else if (target === NOTIFICATIONS_KEY) notificationsOpenedAt = openedAt;
      else if (target) chats[target] = openedAt;
    }
    cursor = page.cursor;
  } while (cursor);
  return {
    ...(baselineAt ? { baselineAt } : {}),
    ...(notificationsOpenedAt ? { notificationsOpenedAt } : {}),
    chats,
  };
}

async function putOpenedAt(
  session: MemberSession,
  target: string,
  openedAt: string,
  chatId?: string,
): Promise<void> {
  await pdsJson(session, "/xrpc/com.atproto.repo.putRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      repo: session.did,
      collection: READ_STATE_COLLECTION,
      rkey: readStateKey(target),
      record: {
        $type: READ_STATE_COLLECTION,
        target,
        ...(chatId ? { chatId } : {}),
        openedAt,
        updatedAt: new Date().toISOString(),
      },
    }),
  });
}

/** First visit writes "now" so old history does not badge. */
export async function ensureReadCursors(session: MemberSession): Promise<ReadCursors> {
  const stored = await listReadCursors(session);
  const now = new Date().toISOString();
  let baselineAt = stored.baselineAt;
  let notificationsOpenedAt = stored.notificationsOpenedAt;
  if (!baselineAt) {
    baselineAt = now;
    await putOpenedAt(session, BASELINE_KEY, baselineAt);
  }
  if (!notificationsOpenedAt) {
    notificationsOpenedAt = baselineAt;
    await putOpenedAt(session, NOTIFICATIONS_KEY, notificationsOpenedAt);
  }
  return {
    baselineAt,
    notificationsOpenedAt,
    chats: stored.chats ?? {},
  };
}

export async function markNotificationsRead(
  session: MemberSession,
  openedAt = new Date().toISOString(),
): Promise<ReadCursors> {
  const cursors = await ensureReadCursors(session);
  await putOpenedAt(session, NOTIFICATIONS_KEY, openedAt);
  return { ...cursors, notificationsOpenedAt: openedAt };
}

export async function markChatRead(
  session: MemberSession,
  chatId: string,
  openedAt = new Date().toISOString(),
): Promise<ReadCursors> {
  const trimmed = chatId.trim();
  if (!parseChatId(trimmed)) throw new Error("Choose a conversation.");
  const cursors = await ensureReadCursors(session);
  await putOpenedAt(session, trimmed, openedAt, trimmed);
  return { ...cursors, chats: { ...cursors.chats, [trimmed]: openedAt } };
}
