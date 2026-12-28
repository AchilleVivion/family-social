import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/unread", () => ({
  loadReadState: vi.fn(),
  saveReadOpen: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { loadReadState, saveReadOpen } from "@/lib/family/unread";
import { GET, POST } from "./route";

const payload = {
  cursors: {
    baselineAt: "2026-12-28T10:00:00.000Z",
    notificationsOpenedAt: "2026-12-28T10:00:00.000Z",
    chats: {},
  },
  unread: { notifications: 0, messages: 0, groups: 0, chats: {} },
  blockers: [],
};

describe("/api/family/read-state", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("returns last-opened timestamps and unread counts", async () => {
    vi.mocked(loadReadState).mockResolvedValue(payload);
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/read-state"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(payload);
  });

  it("marks notifications or a chat read", async () => {
    vi.mocked(saveReadOpen).mockResolvedValue(payload);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/read-state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target: "chat", chat: "group:did:plc:family" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(saveReadOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ target: "chat", chatId: "group:did:plc:family" }),
    );
  });

  it("rejects a missing target and reports load failures", async () => {
    vi.mocked(saveReadOpen).mockRejectedValue(new Error("Choose notifications or a conversation."));
    const bad = await POST(
      new Request("http://127.0.0.1:3000/api/family/read-state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(bad.status).toBe(400);
    vi.mocked(loadReadState).mockRejectedValue(new Error("down"));
    const failed = await GET(new Request("http://127.0.0.1:3000/api/family/read-state"));
    expect(failed.status).toBe(500);
    vi.mocked(saveReadOpen).mockRejectedValue(new Error("disk full"));
    const postFailed = await POST(
      new Request("http://127.0.0.1:3000/api/family/read-state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target: "notifications" }),
      }),
    );
    expect(postFailed.status).toBe(500);
  });
});
