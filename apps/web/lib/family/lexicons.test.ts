import { describe, expect, it } from "vitest";
import {
  contactChatId,
  groupChatId,
  isMessengerOnlyDescription,
  messengerSpaceUri,
  momentsSpaceUri,
  parseChatId,
} from "./lexicons";

describe("family lexicons", () => {
  it("builds space URIs and chat ids", () => {
    expect(momentsSpaceUri("did:plc:abc")).toBe(
      "at:space/did:plc:abc/social.grain.group.pool/self",
    );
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
});
