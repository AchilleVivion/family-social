import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/interactions", () => ({
  clearMomentReaction: vi.fn(),
  reactToMoment: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { clearMomentReaction, reactToMoment } from "@/lib/family/interactions";
import { POST } from "./route";

describe("/api/family/reaction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a moment", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/reaction", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("stores a reaction", async () => {
    vi.mocked(reactToMoment).mockResolvedValue(undefined);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/reaction", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          group: "did:plc:family",
          moment: "at:space/photo",
          emoji: "❤️",
        }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("clears a reaction", async () => {
    vi.mocked(clearMomentReaction).mockResolvedValue(undefined);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/reaction", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          group: "did:plc:family",
          moment: "at:space/photo",
        }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("returns an error when the reaction fails", async () => {
    vi.mocked(reactToMoment).mockRejectedValue(new Error("nope"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/reaction", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          group: "did:plc:family",
          moment: "at:space/photo",
          emoji: "❤️",
        }),
      }),
    );
    expect(response.status).toBe(500);
  });
});
