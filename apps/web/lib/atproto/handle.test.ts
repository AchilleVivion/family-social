import { describe, expect, it } from "vitest";
import {
  completeHandleInput,
  displayHandle,
  displayHandlesInText,
  initialsFromHandle,
  normalizeHandleOrDid,
  storedConversationName,
} from "./handle";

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

describe("completeHandleInput", () => {
  it("appends .bsky.social when the typed value has no dot", () => {
    expect(completeHandleInput(" alice ")).toBe("alice.bsky.social");
    expect(completeHandleInput("@Alice")).toBe("Alice.bsky.social");
  });

  it("keeps a full handle, another domain, or a DID as typed", () => {
    expect(completeHandleInput("alice.bsky.social")).toBe("alice.bsky.social");
    expect(completeHandleInput(" @alice.example.com ")).toBe("alice.example.com");
    expect(completeHandleInput("did:plc:oky5czdrnfjpqslsw2a5iclo")).toBe(
      "did:plc:oky5czdrnfjpqslsw2a5iclo",
    );
  });

  it("returns empty for blank input", () => {
    expect(completeHandleInput("   ")).toBe("");
    expect(completeHandleInput("@")).toBe("");
  });
});

describe("displayHandle", () => {
  it("hides a trailing .bsky.social and keeps the @ prefix", () => {
    expect(displayHandle("alice.bsky.social")).toBe("alice");
    expect(displayHandle("@Alice.Bsky.Social")).toBe("@Alice");
    expect(displayHandle("Chat with them.bsky.social")).toBe("Chat with them");
  });

  it("leaves other domains, group handles, and DIDs fully visible", () => {
    expect(displayHandle("alice.example.com")).toBe("alice.example.com");
    expect(displayHandle("the-family.family-social-group-host.fly.dev")).toBe(
      "the-family.family-social-group-host.fly.dev",
    );
    expect(displayHandle("did:plc:oky5czdrnfjpqslsw2a5iclo")).toBe(
      "did:plc:oky5czdrnfjpqslsw2a5iclo",
    );
    expect(displayHandle("")).toBe("");
  });
});

describe("displayHandlesInText", () => {
  it("shortens Bluesky handles inside a sentence and leaves other domains", () => {
    expect(
      displayHandlesInText("cousin.bsky.social posted in The Family"),
    ).toBe("cousin posted in The Family");
    expect(
      displayHandlesInText("FamilySocial contact request from them.bsky.social"),
    ).toBe("FamilySocial contact request from them");
    expect(displayHandlesInText("alice.example.com posted in The Family")).toBe(
      "alice.example.com posted in The Family",
    );
  });
});

describe("storedConversationName", () => {
  it("keeps the stored handle when the editor still shows the short name", () => {
    expect(storedConversationName("cousin", "cousin.bsky.social")).toBe(
      "cousin.bsky.social",
    );
    expect(storedConversationName(" The Family ", "The Family")).toBe("The Family");
  });

  it("saves a renamed conversation as typed", () => {
    expect(storedConversationName("Sunday chat", "cousin.bsky.social")).toBe(
      "Sunday chat",
    );
  });
});
