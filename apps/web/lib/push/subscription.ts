import { createHash } from "node:crypto";
import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { PUSH_SUBSCRIPTION_COLLECTION } from "@/lib/family/lexicons";
import { publicRepoQuery } from "@/lib/family/space-access";
import { decryptPushSecret, encryptPushSecret } from "./crypto";

export type PushSubscriptionKeys = {
  p256dh: string;
  auth: string;
};

export type BrowserPushSubscription = {
  endpoint: string;
  keys: PushSubscriptionKeys;
};

type StoredRecord = {
  uri: string;
  value?: {
    ciphertext?: string;
  };
};

export function pushSubscriptionKey(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 24);
}

export function parsePushSubscription(value: unknown): BrowserPushSubscription | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof record.endpoint === "string" ? record.endpoint.trim() : "";
  const p256dh = typeof record.keys?.p256dh === "string" ? record.keys.p256dh.trim() : "";
  const auth = typeof record.keys?.auth === "string" ? record.keys.auth.trim() : "";
  if (!endpoint.startsWith("https://") || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
}

function decodeStored(value: StoredRecord["value"]): BrowserPushSubscription | null {
  const ciphertext = value?.ciphertext?.trim() ?? "";
  if (!ciphertext) return null;
  const plain = decryptPushSecret(ciphertext);
  if (!plain) return null;
  try {
    return parsePushSubscription(JSON.parse(plain) as unknown);
  } catch {
    return null;
  }
}

async function listRecords(
  load: (cursor?: string) => Promise<{ records?: StoredRecord[]; cursor?: string }>,
): Promise<BrowserPushSubscription[]> {
  const subscriptions: BrowserPushSubscription[] = [];
  let cursor: string | undefined;
  do {
    const page = await load(cursor);
    for (const record of page.records ?? []) {
      const decoded = decodeStored(record.value);
      if (decoded) subscriptions.push(decoded);
    }
    cursor = page.cursor;
  } while (cursor);
  return subscriptions;
}

export async function listOwnPushSubscriptions(
  session: MemberSession,
): Promise<BrowserPushSubscription[]> {
  return listRecords(async (cursor) => {
    const params = new URLSearchParams({
      repo: session.did,
      collection: PUSH_SUBSCRIPTION_COLLECTION,
      limit: "100",
    });
    if (cursor) params.set("cursor", cursor);
    return pdsJson(session, `/xrpc/com.atproto.repo.listRecords?${params.toString()}`);
  });
}

export async function listPushSubscriptionsForDid(
  did: string,
): Promise<BrowserPushSubscription[]> {
  try {
    return await listRecords((cursor) =>
      publicRepoQuery(did, "com.atproto.repo.listRecords", {
        repo: did,
        collection: PUSH_SUBSCRIPTION_COLLECTION,
        limit: 100,
        cursor,
      }),
    );
  } catch {
    return [];
  }
}

export async function savePushSubscription(
  session: MemberSession,
  subscription: BrowserPushSubscription,
): Promise<void> {
  await pdsJson(session, "/xrpc/com.atproto.repo.putRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      repo: session.did,
      collection: PUSH_SUBSCRIPTION_COLLECTION,
      rkey: pushSubscriptionKey(subscription.endpoint),
      record: {
        $type: PUSH_SUBSCRIPTION_COLLECTION,
        ciphertext: encryptPushSecret(JSON.stringify(subscription)),
        updatedAt: new Date().toISOString(),
      },
    }),
  });
}

export async function deletePushSubscription(
  session: MemberSession,
  endpoint: string,
): Promise<void> {
  const trimmed = endpoint.trim();
  if (!trimmed) throw new Error("Choose a phone notification subscription.");
  await pdsJson(session, "/xrpc/com.atproto.repo.deleteRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      repo: session.did,
      collection: PUSH_SUBSCRIPTION_COLLECTION,
      rkey: pushSubscriptionKey(trimmed),
    }),
  });
}
