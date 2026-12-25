import { describe, expect, it } from "vitest";
import { initialsFromHandle, normalizeHandleOrDid } from "./handle";

describe("normalizeHandleOrDid", () => {
  it("accepts Bluesky handles and strips @", () => {
    expect(normalizeHandleOrDid(" @Alice.Bsky.Social ")).toBe("alice.bsky.social");
  });

  it("accepts DIDs", () => {
    expect(normalizeHandleOrDid("did:plc:oky5czdrnfjpqslsw2a5iclo")).toBe(
      "did:plc:oky5czdrnfjpqslsw2a5iclo",
    );
  });

  it("rejects empty or invalid values", () => {
    expect(normalizeHandleOrDid("")).toBeNull();
    expect(normalizeHandleOrDid("not a handle")).toBeNull();
    expect(normalizeHandleOrDid("did:unknown:abc")).toBeNull();
  });
});

describe("initialsFromHandle", () => {
  it("uses the first handle label", () => {
    expect(initialsFromHandle("alice.bsky.social")).toBe("AL");
  });

  it("falls back when the handle has no letters", () => {
    expect(initialsFromHandle("...")).toBe("FS");
  });
});
