import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import {
  inboxCursor,
  loadMessengerInbox,
  newInboxEvents,
} from "@/lib/family/inbox";

export const maxDuration = 60;

const POLL_MS = 2000;
const STREAM_MS = 50_000;

function encodeEvent(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const stream = new ReadableStream({
      async start(controller) {
        const started = Date.now();
        let cursor = new Map<string, string>();
        let primed = false;
        controller.enqueue(encodeEvent("ready", { ok: true }));
        try {
          while (!request.signal.aborted && Date.now() - started < STREAM_MS) {
            const inbox = await loadMessengerInbox(session);
            if (!primed) {
              cursor = inboxCursor(inbox.items);
              primed = true;
              controller.enqueue(
                encodeEvent("hello", { items: inbox.items, blockers: inbox.blockers }),
              );
            } else {
              for (const item of newInboxEvents(cursor, inbox.items)) {
                controller.enqueue(encodeEvent("message", item));
              }
              cursor = inboxCursor(inbox.items);
            }
            await sleep(POLL_MS, request.signal);
          }
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Live messenger updates stopped.";
          controller.enqueue(encodeEvent("error", { error: message }));
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store, no-transform",
        connection: "keep-alive",
      },
    });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
