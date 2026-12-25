import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/feed", () => ({
  loadFeed: vi.fn(),
  shareMoment: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { loadFeed, shareMoment } from "@/lib/family/feed";
import { GET, POST } from "./route";

describe("/api/family/feed", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("returns the Home feed", async () => {
    vi.mocked(loadFeed).mockResolvedValue({ moments: [], blockers: [] });
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/feed?group=home"),
    );
    expect(response.status).toBe(200);
    expect(loadFeed).toHaveBeenCalledWith(expect.anything(), "home");
  });

  it("rejects an empty share", async () => {
    const form = new FormData();
    form.set("group", "did:plc:abc");
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/feed", {
        method: "POST",
        body: form,
      }),
    );
    expect(response.status).toBe(400);
  });

  it("requires a Famileo group", async () => {
    const form = new FormData();
    form.set("caption", "Hello");
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/feed", {
        method: "POST",
        body: form,
      }),
    );
    expect(response.status).toBe(400);
  });

  it("shares a caption", async () => {
    vi.mocked(shareMoment).mockResolvedValue(undefined);
    const form = new FormData();
    form.set("group", "did:plc:abc");
    form.set("caption", "Hello");
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/feed", {
        method: "POST",
        body: form,
      }),
    );
    expect(response.status).toBe(200);
  });
});
