import { connection } from "next/server";
import webpush from "web-push";
import { getVapidConfig } from "./config";
import { listPushSubscriptionsForDid, type BrowserPushSubscription } from "./subscription";

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
};

let vapidReady = false;

async function ensureVapid(): Promise<boolean> {
  // Next.js 16 can inline process.env at build time unless the request is awaited.
  await connection();
  const config = getVapidConfig();
  if (!config) return false;
  if (!vapidReady) {
    webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
    vapidReady = true;
  }
  return true;
}

export function previewText(value: string, limit = 80): string {
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1).trimEnd()}…`;
}

async function sendOne(subscription: BrowserPushSubscription, payload: PushPayload): Promise<void> {
  await webpush.sendNotification(
    {
      endpoint: subscription.endpoint,
      keys: subscription.keys,
    },
    JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || "/",
    }),
    { TTL: 60 * 60, urgency: "high" },
  );
}

/** Sends a phone notification to every stored device. Failures stay local to that device. */
export async function sendPushToDid(did: string, payload: PushPayload): Promise<void> {
  if (!(await ensureVapid())) return;
  const subscriptions = await listPushSubscriptionsForDid(did);
  await Promise.allSettled(subscriptions.map((subscription) => sendOne(subscription, payload)));
}

export async function sendPushToDids(dids: string[], payload: PushPayload): Promise<void> {
  const unique = [...new Set(dids.filter((did) => did.startsWith("did:")))];
  await Promise.allSettled(unique.map((did) => sendPushToDid(did, payload)));
}

/** Test helper so a later config change can re-apply VAPID details. */
export function resetVapidForTests(): void {
  vapidReady = false;
}
