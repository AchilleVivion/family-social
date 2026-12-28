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
vi.mock("@/lib/push/notify", () => ({
  notifyQuietly: vi.fn(async (task: () => Promise<void>) => task()),
  notifyContactRequest: vi.fn(),
  notifyContactAccepted: vi.fn(),
}));
vi.mock("@/lib/family/contacts", () => ({
  removeContactForBoth: vi.fn(),
}));

vi.mock("@/lib/family/direct-contacts", () => ({
  acceptDirectRequest: vi.fn(),
  declineDirectRequest: vi.fn(),
}));

import { acceptDirectRequest, declineDirectRequest } from "@/lib/family/direct-contacts";
import { requireMemberSession } from "@/lib/atproto/session";
import { removeContactForBoth } from "@/lib/family/contacts";
import { requestContactByHandle } from "@/lib/family/interactions";
import { notifyContactAccepted, notifyContactRequest } from "@/lib/push/notify";
import { DELETE, PATCH, POST } from "./route";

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
    expect(notifyContactRequest).toHaveBeenCalled();
  });

  it("does not push a contact request when the people already share a group", async () => {
    vi.mocked(requestContactByHandle).mockResolvedValue({
      did: "did:plc:them",
      pending: false,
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
    expect(notifyContactRequest).not.toHaveBeenCalled();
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

describe("PATCH /api/family/contacts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });
  const patch = (body: unknown) =>
    PATCH(
      new Request("http://127.0.0.1:3000/api/family/contacts", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  it("accepts or declines a contact request", async () => {
    expect((await patch({ did: "did:plc:them", accept: true })).status).toBe(200);
    expect(acceptDirectRequest).toHaveBeenCalledWith({ did: "did:plc:me" }, "did:plc:them");
    expect(notifyContactAccepted).toHaveBeenCalledWith({ did: "did:plc:me" }, "did:plc:them");
    expect((await patch({ did: "did:plc:them", decline: true })).status).toBe(200);
    expect(declineDirectRequest).toHaveBeenCalledWith({ did: "did:plc:me" }, "did:plc:them");
  });

  it("rejects an incomplete answer and reports failures", async () => {
    expect((await patch({ did: "did:plc:them" })).status).toBe(400);
    expect((await patch({ accept: true })).status).toBe(400);
    vi.mocked(acceptDirectRequest).mockRejectedValue(new Error("gone"));
    expect((await patch({ did: "did:plc:them", accept: true })).status).toBe(500);
  });
});
