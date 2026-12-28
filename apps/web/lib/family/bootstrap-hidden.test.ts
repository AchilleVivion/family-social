import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./host", () => ({
  requireGroupHostUrl: vi.fn(() => "https://family-social-group-host.fly.dev"),
}));
vi.mock("./groups", () => ({
  getActorSelf: vi.fn(async () => ({ canCreateGroup: true })),
  loadMembershipGroups: vi.fn(async () => []),
}));
vi.mock("./chat", () => ({
  conversationsFromGroups: vi.fn(() => []),
  listFamilyMembersAsContacts: vi.fn(async () => []),
}));
vi.mock("./contacts", () => ({
  hiddenContactDids: vi.fn(async () => {
    throw new Error("hidden failed");
  }),
  listContactChatConversations: vi.fn(async () => []),
  redeemContactInvites: vi.fn(async () => undefined),
  syncSharedGroupContacts: vi.fn(async () => undefined),
}));
vi.mock("./inbox", () => ({
  loadMessengerInbox: vi.fn(async () => ({ items: [], blockers: [] })),
}));
vi.mock("./interactions", () => ({
  listContactRequests: vi.fn(async () => []),
  listPendingInvites: vi.fn(async () => []),
}));
vi.mock("./prefs", () => ({
  applyConversationPrefs: vi.fn((conversations) => conversations),
  listConversationPrefs: vi.fn(async () => []),
}));

import { loadBootstrap } from "./bootstrap";

describe("bootstrap contact hiding", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: async () => ({ inviteCodeRequired: false }),
      }),
    );
  });

  it("keeps conversations when hidden contact lookup fails", async () => {
    await expect(
      loadBootstrap({ did: "did:plc:me" } as never),
    ).resolves.toMatchObject({ conversations: [] });
  });
});
