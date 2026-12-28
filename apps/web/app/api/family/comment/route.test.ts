import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/interactions", () => ({
  commentOnMoment: vi.fn(),
}));
vi.mock("@/lib/push/notify", () => ({
  notifyQuietly: vi.fn(async (task: () => Promise<void>) => task()),
  notifyMomentComment: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { commentOnMoment } from "@/lib/family/interactions";
import { POST } from "./route";

describe("/api/family/comment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a moment", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/comment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("writes a comment", async () => {
    vi.mocked(commentOnMoment).mockResolvedValue(undefined);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/comment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          group: "did:plc:family",
          moment: "at:space/photo",
          text: "Yum",
        }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("returns an error when the comment fails", async () => {
    vi.mocked(commentOnMoment).mockRejectedValue(new Error("nope"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/comment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          group: "did:plc:family",
          moment: "at:space/photo",
          text: "Yum",
        }),
      }),
    );
    expect(response.status).toBe(500);
  });
});
