import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
}));

import { pdsJson } from "@/lib/atproto/session";
import {
  ensureReadCursors,
  listReadCursors,
  markChatRead,
  markNotificationsRead,
  readStateKey,
} from "./read-state";

const session = { did: "did:plc:me" } as never;

describe("member PDS read state", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("hashes chat ids and keeps reserved keys", () => {
    expect(readStateKey("baseline")).toBe("baseline");
    expect(readStateKey("notifications")).toBe("notifications");
    expect(readStateKey("group:did:plc:abc")).toMatch(/^[0-9a-f]{24}$/);
  });

  it("reads last-opened records across pages", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({
        records: [
          { uri: "at://1", value: { target: "baseline", openedAt: "2026-12-28T10:00:00.000Z" } },
          { uri: "at://2", value: { openedAt: "skip" } },
        ],
        cursor: "next",
      })
      .mockResolvedValueOnce({
        records: [
          {
            uri: "at://3",
            value: {
              target: "contact:did:plc:priya",
              chatId: "contact:did:plc:priya",
              openedAt: "2026-12-28T11:00:00.000Z",
            },
          },
          {
            uri: "at://4",
            value: { target: "notifications", openedAt: "2026-12-28T10:30:00.000Z" },
          },
        ],
      });
    await expect(listReadCursors(session)).resolves.toEqual({
      baselineAt: "2026-12-28T10:00:00.000Z",
      notificationsOpenedAt: "2026-12-28T10:30:00.000Z",
      chats: { "contact:did:plc:priya": "2026-12-28T11:00:00.000Z" },
    });
  });

  it("writes the current time on first visit so history does not badge", async () => {
    vi.mocked(pdsJson).mockResolvedValueOnce({}).mockResolvedValue({});
    const cursors = await ensureReadCursors(session);
    expect(cursors.baselineAt).toBe(cursors.notificationsOpenedAt);
    expect(cursors.chats).toEqual({});
    expect(pdsJson).toHaveBeenCalledWith(
      session,
      "/xrpc/com.atproto.repo.putRecord",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("reuses stored timestamps and can mark a chat or notifications read", async () => {
    vi.mocked(pdsJson).mockResolvedValue({
      records: [
        { uri: "at://1", value: { target: "baseline", openedAt: "2026-12-28T10:00:00.000Z" } },
        {
          uri: "at://2",
          value: { target: "notifications", openedAt: "2026-12-28T10:00:00.000Z" },
        },
      ],
    });
    await expect(ensureReadCursors(session)).resolves.toMatchObject({
      baselineAt: "2026-12-28T10:00:00.000Z",
    });
    await markNotificationsRead(session, "2026-12-28T12:00:00.000Z");
    await markChatRead(session, "group:did:plc:family", "2026-12-28T12:01:00.000Z");
    await expect(markChatRead(session, "nope")).rejects.toThrow(/conversation/);
  });

  it("reads a chat timestamp from chatId when target is missing", async () => {
    vi.mocked(pdsJson).mockResolvedValue({
      records: [
        {
          uri: "at://5",
          value: { chatId: "group:did:plc:family", openedAt: "2026-12-28T12:00:00.000Z" },
        },
      ],
    });
    await expect(listReadCursors(session)).resolves.toEqual({
      chats: { "group:did:plc:family": "2026-12-28T12:00:00.000Z" },
    });
  });
});
