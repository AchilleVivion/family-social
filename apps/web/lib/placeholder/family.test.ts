import { describe, expect, it } from "vitest";
import {
  conversationById,
  conversations,
  emptyDrafts,
  groupById,
  groups,
  messagesForChat,
  momentsForGroup,
  seededThreads,
} from "./family";

describe("placeholder family data", () => {
  it("includes The Family and two side-of-family groups", () => {
    expect(groups.map((group) => group.name)).toEqual([
      "The Family",
      "Mom's side",
      "Dad's side",
    ]);
  });

  it("keeps Famileo chats plus messenger-only groups and contacts", () => {
    expect(conversations.filter((item) => item.kind === "famileo-group")).toHaveLength(3);
    expect(conversations.some((item) => item.id === "chat-cousins")).toBe(true);
    expect(conversations.some((item) => item.kind === "contact")).toBe(true);
    expect(conversationById("chat-weekend").name).toBe("Weekend plans");
    expect(conversationById("chat-family").blurb).toMatch(/Famileo/);
    expect(conversationById("chat-cousins").blurb).toMatch(/Messenger-only/);
    expect(conversationById("dm-priya").blurb).toMatch(/Direct/);
  });

  it("returns group-scoped moments and chat-scoped messages", () => {
    expect(groupById("family").memberCount).toBeGreaterThan(0);
    expect(momentsForGroup("maternal").every((m) => m.groupId === "maternal")).toBe(
      true,
    );
    expect(messagesForChat("chat-paternal").length).toBeGreaterThan(3);
    expect(messagesForChat("dm-priya").every((m) => m.chatId === "dm-priya")).toBe(
      true,
    );
    expect(seededThreads()["chat-family"].length).toBeGreaterThan(3);
    expect(emptyDrafts()["dm-leo"]).toBe("");
  });

  it("rejects unknown group and conversation ids", () => {
    expect(() => groupById("unknown" as "family")).toThrow(/Unknown placeholder group/);
    expect(() => conversationById("unknown" as "chat-family")).toThrow(
      /Unknown placeholder conversation/,
    );
  });
});
