import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/identity", () => ({
  resolveHandleForDid: vi.fn(async (did: string) =>
    did === "did:plc:known" ? "known.bsky.social" : null,
  ),
}));

import { authorName } from "./authors";

describe("authorName", () => {
  it("caches resolved handles and falls back to the DID", async () => {
    const cache = new Map<string, string>();
    await expect(authorName("did:plc:known", cache)).resolves.toBe("known.bsky.social");
    await expect(authorName("did:plc:known", cache)).resolves.toBe("known.bsky.social");
    await expect(authorName("did:plc:unknown", cache)).resolves.toBe("did:plc:unknown");
  });
});
