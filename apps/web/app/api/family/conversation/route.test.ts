import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/conversations", () => ({
  updateConversationAppearance: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { updateConversationAppearance } from "@/lib/family/conversations";
import { POST } from "./route";

describe("POST /api/family/conversation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a conversation", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/conversation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Family" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("saves a conversation name", async () => {
    vi.mocked(updateConversationAppearance).mockResolvedValue({
      chatId: "group:did:plc:family",
      name: "Family",
    });
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/conversation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat: "group:did:plc:family", name: "Family" }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("saves a multipart conversation update", async () => {
    vi.mocked(updateConversationAppearance).mockResolvedValue({
      chatId: "group:did:plc:family",
      name: "Family",
    });
    const form = new FormData();
    form.set("chat", "group:did:plc:family");
    form.set("name", "Family");
    form.set("icon", "🏠");
    form.set("avatar", new File(["img"], "icon.png", { type: "image/png" }));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/conversation", {
        method: "POST",
        body: form,
      }),
    );
    expect(response.status).toBe(200);
    expect(updateConversationAppearance).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        chatId: "group:did:plc:family",
        avatar: expect.objectContaining({ mimeType: "image/png" }),
      }),
    );
  });

  it("returns an error when saving fails", async () => {
    vi.mocked(updateConversationAppearance).mockRejectedValue(new Error("nope"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/conversation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat: "group:did:plc:family", name: "Family" }),
      }),
    );
    expect(response.status).toBe(500);
  });
});
