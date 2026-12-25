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
  return { ...actual, hostBlob: vi.fn() };
});

import { requireMemberSession } from "@/lib/atproto/session";
import { requireMembership } from "@/lib/family/groups";
import { hostBlob } from "@/lib/family/host";
import { GET } from "./route";

describe("GET /api/family/blob", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires blob parameters", async () => {
    const response = await GET(
      new Request("http://127.0.0.1:3000/api/family/blob"),
    );
    expect(response.status).toBe(400);
  });

  it("refuses blobs from groups the user is not in", async () => {
    vi.mocked(requireMembership).mockRejectedValue(new Error("You are not a member of that group."));
    const response = await GET(
      new Request(
        "http://127.0.0.1:3000/api/family/blob?group=did:plc:x&space=s&repo=r&cid=c",
      ),
    );
    expect(response.status).toBe(500);
  });

  it("reports when the host cannot serve the photo", async () => {
    vi.mocked(requireMembership).mockResolvedValue({
      did: "did:plc:x",
      handle: "g",
    });
    vi.mocked(hostBlob).mockResolvedValue(new Response("missing", { status: 404 }));
    const response = await GET(
      new Request(
        "http://127.0.0.1:3000/api/family/blob?group=did:plc:x&space=s&repo=r&cid=c",
      ),
    );
    expect(response.status).toBe(404);
  });

  it("proxies a member photo", async () => {
    vi.mocked(requireMembership).mockResolvedValue({
      did: "did:plc:x",
      handle: "g",
    });
    vi.mocked(hostBlob).mockResolvedValue(
      new Response("img", { status: 200, headers: { "content-type": "image/jpeg" } }),
    );
    const response = await GET(
      new Request(
        "http://127.0.0.1:3000/api/family/blob?group=did:plc:x&space=s&repo=r&cid=c",
      ),
    );
    expect(response.status).toBe(200);
  });

  it("defaults the photo content type when the host omits it", async () => {
    vi.mocked(requireMembership).mockResolvedValue({
      did: "did:plc:x",
      handle: "g",
    });
    vi.mocked(hostBlob).mockResolvedValue({
      ok: true,
      status: 200,
      body: "img",
      headers: { get: () => null },
    } as never);
    const response = await GET(
      new Request(
        "http://127.0.0.1:3000/api/family/blob?group=did:plc:x&space=s&repo=r&cid=c",
      ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
  });
});
