import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/inbox", () => ({
  loadMessengerInbox: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { loadMessengerInbox } from "@/lib/family/inbox";
import { GET } from "./route";

describe("/api/family/messages/inbox", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("returns the membership-scoped inbox", async () => {
    vi.mocked(loadMessengerInbox).mockResolvedValue({ items: [], blockers: [] });
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/messages/inbox"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ items: [], blockers: [] });
  });

  it("returns an error when the inbox cannot load", async () => {
    vi.mocked(loadMessengerInbox).mockRejectedValue(new Error("inbox down"));
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/messages/inbox"));
    expect(response.status).toBe(500);
  });
});
