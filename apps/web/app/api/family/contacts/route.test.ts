import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/family/interactions", () => ({
  requestContactByHandle: vi.fn(),
}));
vi.mock("@/lib/family/contacts", () => ({
  removeContactForBoth: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { removeContactForBoth } from "@/lib/family/contacts";
import { requestContactByHandle } from "@/lib/family/interactions";
import { DELETE, POST } from "./route";

describe("POST /api/family/contacts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a handle", async () => {
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/contacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("requests a contact", async () => {
    vi.mocked(requestContactByHandle).mockResolvedValue({
      did: "did:plc:them",
      pending: true,
      blockers: [],
    });
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/contacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: "them.bsky.social" }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("returns an error when the request fails", async () => {
    vi.mocked(requestContactByHandle).mockRejectedValue(new Error("missing"));
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/family/contacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: "missing.bsky.social" }),
      }),
    );
    expect(response.status).toBe(500);
  });
});

describe("DELETE /api/family/contacts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("requires a contact DID", async () => {
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/contacts", { method: "DELETE" }),
    );
    expect(response.status).toBe(400);
  });

  it("removes a contact for both people", async () => {
    vi.mocked(removeContactForBoth).mockResolvedValue();
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/contacts?did=did:plc:them", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(200);
    expect(removeContactForBoth).toHaveBeenCalledWith({ did: "did:plc:me" }, "did:plc:them");
  });

  it("returns an error when removal fails", async () => {
    vi.mocked(removeContactForBoth).mockRejectedValue(new Error("Could not remove that contact."));
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/family/contacts?did=did:plc:them", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(500);
  });
});
