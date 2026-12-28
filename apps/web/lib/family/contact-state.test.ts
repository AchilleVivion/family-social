import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
}));

vi.mock("./space-access", () => ({ publicRepoQuery: vi.fn() }));

import { publicRepoQuery } from "./space-access";
import { pdsJson } from "@/lib/atproto/session";
import {
  contactStateKey,
  listAcceptedContactNotices,
  listContactRelations,
  peerContactRelation,
  saveContactRelation,
} from "./contact-state";

const session = { did: "did:plc:me" } as never;

describe("contact state", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("hashes peer DIDs into record keys", () => {
    expect(contactStateKey("did:plc:them")).toMatch(/^[0-9a-f]{24}$/);
  });

  it("reads pending and accepted relations across pages", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({
        records: [
          {
            uri: "at://1",
            value: {
              peerDid: "did:plc:them",
              peerHandle: "them.bsky.social",
              status: "pending",
              createdAt: "2026-12-27T10:00:00.000Z",
            },
          },
          { uri: "at://2", value: { status: "pending" } },
        ],
        cursor: "next",
      })
      .mockResolvedValueOnce({
        records: [
          {
            uri: "at://3",
            value: {
              peerDid: "did:plc:priya",
              status: "accepted",
              createdAt: "2026-12-27T11:00:00.000Z",
            },
          },
        ],
      });
    await expect(listContactRelations(session)).resolves.toEqual([
      expect.objectContaining({ peerDid: "did:plc:them", status: "pending" }),
      expect.objectContaining({ peerDid: "did:plc:priya", status: "accepted" }),
    ]);
  });

  it("writes a relation onto the signed-in PDS", async () => {
    vi.mocked(pdsJson).mockResolvedValue({});
    await saveContactRelation(session, {
      peerDid: "did:plc:them",
      status: "pending",
      createdAt: "2026-12-27T10:00:00.000Z",
    });
    expect(pdsJson).toHaveBeenCalledWith(
      session,
      "/xrpc/com.atproto.repo.putRecord",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("returns no notices when the PDS cannot list relations", async () => {
    vi.mocked(pdsJson).mockRejectedValue(new Error("down"));
    await expect(listAcceptedContactNotices(session)).resolves.toEqual([]);
  });

  it("lists only accepted relations as notices", async () => {
    vi.mocked(pdsJson).mockResolvedValue({
      records: [
        {
          uri: "at://pending",
          value: { peerDid: "did:plc:them", status: "pending", createdAt: "2026-12-27T10:00:00.000Z" },
        },
        {
          uri: "at://accepted",
          value: {
            peerDid: "did:plc:priya",
            status: "accepted",
            createdAt: "2026-12-27T11:00:00.000Z",
          },
        },
      ],
    });
    await expect(listAcceptedContactNotices(session)).resolves.toEqual([
      expect.objectContaining({ peerDid: "did:plc:priya", status: "accepted" }),
    ]);
  });

  it("reads another person's public contact state from their PDS", async () => {
    const record = {
      uri: "at://peer",
      value: { peerDid: "did:plc:me", status: "removed", createdAt: "2026-12-27T12:00:00.000Z" },
    };
    vi.mocked(publicRepoQuery).mockResolvedValueOnce({ records: [record] }).mockResolvedValueOnce(record);
    await expect(listContactRelations(session, "did:plc:them")).resolves.toEqual([
      expect.objectContaining({ peerDid: "did:plc:me", status: "removed" }),
    ]);
    expect(publicRepoQuery).toHaveBeenCalledWith(
      "did:plc:them",
      "com.atproto.repo.listRecords",
      expect.objectContaining({ repo: "did:plc:them" }),
    );
    await expect(peerContactRelation("did:plc:them", "did:plc:me")).resolves.toMatchObject({
      status: "removed",
    });
    vi.mocked(publicRepoQuery).mockRejectedValueOnce(new Error("down"));
    await expect(peerContactRelation("did:plc:them", "did:plc:me")).rejects.toThrow("down");
  });

  it("skips unknown statuses and rejects a blank peer", async () => {
    vi.mocked(pdsJson).mockResolvedValue({
      records: [{ uri: "at://x", value: { peerDid: "did:plc:them", status: "weird" } }],
    });
    await expect(listContactRelations(session)).resolves.toEqual([]);
    await expect(
      saveContactRelation(session, {
        peerDid: "not-a-did",
        status: "pending",
        createdAt: "2026-12-27T10:00:00.000Z",
      }),
    ).rejects.toThrow(/contact/);
  });
});
