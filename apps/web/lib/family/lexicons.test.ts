import { describe, expect, it } from "vitest";
import {
  contactChatDescription,
  contactChatId,
  sortedDidPair,
  contactChatPeer,
  groupChatId,
  inboxSpaceUri,
  membersSpaceUri,
  isContactChatDescription,
  isMessengerOnlyDescription,
  messengerSpaceUri,
  momentsSpaceUri,
  parseChatId,
  MOMENTS_COMMENT_COLLECTION,
  MOMENTS_REACTION_COLLECTION,
  PUSH_SUBSCRIPTION_COLLECTION,
  READ_STATE_COLLECTION,
  spaceAuthority,
} from "./lexicons";

describe("family lexicons", () => {
  it("builds space URIs and chat ids", () => {
    expect(momentsSpaceUri("did:plc:abc")).toBe(
      "at:space/did:plc:abc/social.grain.group.pool/self",
    );
    expect(MOMENTS_COMMENT_COLLECTION).toBe("social.grain.comment");
    expect(MOMENTS_REACTION_COLLECTION).toBe("social.familysocial.moment.reaction");
    expect(PUSH_SUBSCRIPTION_COLLECTION).toBe("social.familysocial.push.subscription");
    expect(READ_STATE_COLLECTION).toBe("social.familysocial.read.state");
    expect(messengerSpaceUri("did:plc:abc")).toBe(
      "at:space/did:plc:abc/social.kinspaces.community/chat",
    );
    expect(groupChatId("did:plc:abc")).toBe("group:did:plc:abc");
    expect(contactChatId("did:plc:xyz")).toBe("contact:did:plc:xyz");
  });

  it("parses chat ids and messenger-only markers", () => {
    expect(parseChatId("group:did:plc:abc")).toEqual({
      kind: "group",
      did: "did:plc:abc",
    });
    expect(parseChatId("contact:did:plc:xyz")).toEqual({
      kind: "contact",
      did: "did:plc:xyz",
    });
    expect(parseChatId("nope")).toBeNull();
    expect(parseChatId("group:handle")).toBeNull();
    expect(parseChatId("contact:handle")).toBeNull();
    expect(isMessengerOnlyDescription("FamilySocial messenger-only group")).toBe(
      true,
    );
    expect(isMessengerOnlyDescription("Famileo")).toBe(false);
  });

  it("identifies contact chat descriptions and peers", () => {
    expect(sortedDidPair("did:plc:b", "did:plc:a")).toEqual(["did:plc:a", "did:plc:b"]);
    expect(sortedDidPair("did:plc:a", "did:plc:b")).toEqual(["did:plc:a", "did:plc:b"]);
    const description = contactChatDescription("did:plc:b", "did:plc:a");
    expect(description).toBe("FamilySocial contact chat did:plc:a did:plc:b");
    expect(isContactChatDescription(description)).toBe(true);
    expect(contactChatPeer(description, "did:plc:a")).toBe("did:plc:b");
    expect(contactChatPeer(description, "did:plc:other")).toBeNull();
    expect(contactChatPeer("Famileo", "did:plc:a")).toBeNull();
    expect(contactChatPeer(undefined, "did:plc:a")).toBeNull();
    expect(contactChatPeer("FamilySocial contact chat did:plc:a did:plc:a", "did:plc:a")).toBeNull();
    expect(inboxSpaceUri("did:plc:a")).toBe("at:space/did:plc:a/org.atgrp.inbox/self");
    expect(membersSpaceUri("did:plc:abc")).toBe(
      "at:space/did:plc:abc/org.atgrp.members/self",
    );
    expect(spaceAuthority("at:space/did:plc:abc/org.atgrp.members/self")).toBe("did:plc:abc");
    expect(spaceAuthority("at:space/")).toBe("");
  });
});
