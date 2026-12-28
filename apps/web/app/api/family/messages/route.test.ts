import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/chat", () => ({
  loadThread: vi.fn(),
  sendChatMessage: vi.fn(),
}));
vi.mock("@/lib/push/notify", () => ({
  notifyQuietly: vi.fn(async (task: () => Promise<void>) => task()),
  notifyNewMessage: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { loadThread, sendChatMessage } from "@/lib/family/chat";
import { GET, POST } from "./route";

describe("/api/family/messages", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a chat id", async () => {
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/messages"),
    );
    expect(response.status).toBe(400);
  });

  it("returns a thread", async () => {
    vi.mocked(loadThread).mockResolvedValue({ messages: [], blockers: [] });
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/messages?chat=group:did:plc:abc"),
    );
    expect(response.status).toBe(200);
  });

  it("requires chat and text", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat: "group:did:plc:abc" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("requires a chat id in the message body", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "Hi" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("returns an error when the thread cannot load", async () => {
    vi.mocked(loadThread).mockRejectedValue(new Error("thread down"));
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/messages?chat=group:did:plc:abc"),
    );
    expect(response.status).toBe(500);
  });

  it("returns an error when send fails", async () => {
    vi.mocked(sendChatMessage).mockRejectedValue(new Error("send down"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat: "group:did:plc:abc", text: "Hi" }),
      }),
    );
    expect(response.status).toBe(500);
  });

  it("sends a message", async () => {
    vi.mocked(sendChatMessage).mockResolvedValue({ uri: "at:space/msg", cid: "bafy" });
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat: "group:did:plc:abc", text: "Hi" }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      uri: "at:space/msg",
    });
  });
});
