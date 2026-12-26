import { describe, expect, it, vi } from "vitest";
import { resolveDidForHandle, resolveHandleForDid } from "./identity";

describe("resolveHandleForDid", () => {
  it("reads the at:// handle from a PLC document", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ alsoKnownAs: ["at://alice.bsky.social"] }),
    );
    await expect(
      resolveHandleForDid("did:plc:abc", fetchImpl as unknown as typeof fetch),
    ).resolves.toBe("alice.bsky.social");
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://plc.directory/did%3Aplc%3Aabc",
      expect.any(Object),
    );
  });

  it("loads did:web documents from the host", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ alsoKnownAs: ["at://alice.example"] }),
    );
    await expect(
      resolveHandleForDid("did:web:alice.example", fetchImpl as unknown as typeof fetch),
    ).resolves.toBe("alice.example");
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://alice.example/.well-known/did.json",
      expect.any(Object),
    );
  });

  it("returns null for an empty did:web host or a failed fetch", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    await expect(
      resolveHandleForDid("did:web:", fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull();
    await expect(
      resolveHandleForDid("did:plc:abc", fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull();
  });

  it("returns null when the document has no handle", async () => {
    const fetchImpl = vi.fn(async () => Response.json({}));
    await expect(
      resolveHandleForDid("did:plc:abc", fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull();
  });
});

describe("resolveDidForHandle", () => {
  it("reads a DID from the public Bluesky resolver", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ did: "did:plc:priya" }));
    await expect(
      resolveDidForHandle("priya.bsky.social", fetchImpl as unknown as typeof fetch),
    ).resolves.toBe("did:plc:priya");
  });

  it("returns null when the handle cannot be resolved", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    await expect(
      resolveDidForHandle("missing.bsky.social", fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull();
  });

  it("returns null when the resolver omits a DID", async () => {
    const fetchImpl = vi.fn(async () => Response.json({}));
    await expect(
      resolveDidForHandle("priya.bsky.social", fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull();
  });
});
