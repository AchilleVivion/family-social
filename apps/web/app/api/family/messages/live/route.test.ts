import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/inbox", async () => {
  const actual = await vi.importActual<typeof import("@/lib/family/inbox")>(
    "@/lib/family/inbox",
  );
  return { ...actual, loadMessengerInbox: vi.fn() };
});

import { requireMemberSession } from "@/lib/atproto/session";
import { loadMessengerInbox } from "@/lib/family/inbox";
import { GET } from "./route";

const item = {
  chatId: "group:did:plc:abc",
  conversationName: "The Family",
  messageId: "m1",
  author: "Priya",
  preview: "Dessert?",
  createdAt: "2026-12-26T10:00:00.000Z",
  mine: false,
};

describe("/api/family/messages/live", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useRealTimers();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("returns an error when the session is missing", async () => {
    vi.mocked(requireMemberSession).mockRejectedValue(new Error("Sign in"));
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/messages/live"));
    expect(response.status).toBe(500);
  });

  it("streams a hello snapshot and a later message without storing bodies", async () => {
    vi.mocked(loadMessengerInbox)
      .mockResolvedValueOnce({ items: [item], blockers: [] })
      .mockResolvedValue({
        items: [{ ...item, messageId: "m2", preview: "Picnic photos?" }],
        blockers: [],
      });
    const abort = new AbortController();
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/messages/live", {
        signal: abort.signal,
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/text\/event-stream/);
    const reader = response.body?.getReader();
    expect(reader).toBeTruthy();
    const decoder = new TextDecoder();
    let text = "";
    const started = Date.now();
    while (Date.now() - started < 5000) {
      const chunk = await reader!.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value);
      if (text.includes("event: message")) break;
    }
    abort.abort();
    await reader!.cancel();
    expect(text).toContain("event: ready");
    expect(text).toContain("event: hello");
    expect(text).toContain("event: message");
    expect(text).toContain("Picnic photos?");
  });

  it("emits an error event when the inbox poll fails", async () => {
    vi.mocked(loadMessengerInbox).mockRejectedValue(new Error("watch failed"));
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/messages/live"));
    const text = await response.text();
    expect(text).toContain("event: error");
    expect(text).toContain("watch failed");
  });
});
