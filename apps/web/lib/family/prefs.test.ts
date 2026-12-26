import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
}));

import { pdsJson } from "@/lib/atproto/session";
import {
  applyConversationPrefs,
  conversationPrefKey,
  listConversationPrefs,
  saveConversationPref,
} from "./prefs";

const session = { did: "did:plc:me" } as never;

describe("conversation prefs", () => {
  it("hashes chat ids into record keys", () => {
    expect(conversationPrefKey("group:did:plc:abc")).toMatch(/^[0-9a-f]{24}$/);
  });

  it("overlays saved names and icons", () => {
    expect(
      applyConversationPrefs(
        [{ id: "contact:did:plc:priya", name: "Priya" }],
        [{ chatId: "contact:did:plc:priya", name: "Aunt Priya", icon: "🌟" }],
      ),
    ).toEqual([{ id: "contact:did:plc:priya", name: "Aunt Priya", icon: "🌟" }]);
  });

  it("reads saved conversation prefs across pages", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({
        records: [
          { uri: "at://1", value: { chatId: "group:did:plc:a", name: " Family ", icon: " 🏠 " } },
          { uri: "at://2", value: { name: "skipped" } },
        ],
        cursor: "next",
      })
      .mockResolvedValueOnce({
        records: [{ uri: "at://3", value: { chatId: "contact:did:plc:b" } }],
      });
    await expect(listConversationPrefs(session)).resolves.toEqual([
      { chatId: "group:did:plc:a", name: "Family", icon: "🏠" },
      { chatId: "contact:did:plc:b", name: undefined, icon: undefined },
    ]);
  });

  it("saves a conversation pref and rejects a blank chat", async () => {
    vi.mocked(pdsJson).mockResolvedValue({});
    await expect(saveConversationPref(session, { chatId: "  ", name: "X" })).rejects.toThrow(
      /conversation/,
    );
    await saveConversationPref(session, { chatId: "group:did:plc:a", name: "Family", icon: "🏠" });
    expect(pdsJson).toHaveBeenCalledWith(
      session,
      "/xrpc/com.atproto.repo.putRecord",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

beforeEach(() => {
  vi.resetAllMocks();
});

