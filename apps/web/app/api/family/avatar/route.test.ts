import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/groups", () => ({
  requireMembership: vi.fn(),
}));
vi.mock("@/lib/family/host", async () => {
  const actual = await vi.importActual<typeof import("@/lib/family/host")>(
    "@/lib/family/host",
  );
  return { ...actual, hostGroupImage: vi.fn() };
});

import { requireMemberSession } from "@/lib/atproto/session";
import { requireMembership } from "@/lib/family/groups";
import { hostGroupImage } from "@/lib/family/host";
import { GET } from "./route";

describe("GET /api/family/avatar", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires group and cid", async () => {
    const response = await GET(new Request("http://127.0.0.1:3000/api/family/avatar"));
    expect(response.status).toBe(400);
  });

  it("returns the group image", async () => {
    vi.mocked(requireMembership).mockResolvedValue({
      did: "did:plc:family",
      handle: "family.example",
    });
    vi.mocked(hostGroupImage).mockResolvedValue(
      new Response("img", { status: 200, headers: { "content-type": "image/png" } }),
    );
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/avatar?group=did:plc:family&cid=bafy"),
    );
    expect(response.status).toBe(200);
  });

  it("returns the host status when the image is missing", async () => {
    vi.mocked(requireMembership).mockResolvedValue({
      did: "did:plc:family",
      handle: "family.example",
    });
    vi.mocked(hostGroupImage).mockResolvedValue(new Response("missing", { status: 404 }));
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/avatar?group=did:plc:family&cid=bafy"),
    );
    expect(response.status).toBe(404);
  });

  it("returns an error when membership fails", async () => {
    vi.mocked(requireMembership).mockRejectedValue(new Error("not a member"));
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/avatar?group=did:plc:family&cid=bafy"),
    );
    expect(response.status).toBe(500);
  });
});
