import { describe, expect, it } from "vitest";
import { classifyGroup, generateGroupAddressId, generatedGroupHandle } from "./groups";

describe("classifyGroup", () => {
  it("treats marked groups as messenger-only", () => {
    expect(
      classifyGroup({
        description: "FamilySocial messenger-only group",
        momentsSpace: "at:space/did:plc:a/social.grain.group.pool/self",
        messengerSpace: "at:space/did:plc:a/social.kinspaces.community/chat",
      }),
    ).toBe("messenger-only");
  });

  it("treats groups with only a messenger Space as messenger-only", () => {
    expect(
      classifyGroup({
        description: "",
        momentsSpace: null,
        messengerSpace: "at:space/did:plc:a/social.kinspaces.community/chat",
      }),
    ).toBe("messenger-only");
  });

  it("treats contact chats as messenger-only", () => {
    expect(
      classifyGroup({
        description: "FamilySocial contact chat did:plc:a did:plc:b",
        momentsSpace: null,
        messengerSpace: null,
      }),
    ).toBe("messenger-only");
  });

  it("treats remaining membership groups as Famileo", () => {
    expect(
      classifyGroup({
        description: "The Family",
        momentsSpace: null,
        messengerSpace: null,
      }),
    ).toBe("famileo");
  });
});

describe("generated group address", () => {
  it("uses fs- plus 16 hex characters as the host handle label", () => {
    const addressId = generateGroupAddressId();
    expect(addressId).toMatch(/^fs-[0-9a-f]{16}$/);
    expect(
      generatedGroupHandle(
        "https://family-social-group-host.fly.dev",
        addressId,
      ),
    ).toBe(`${addressId}.family-social-group-host.fly.dev`);
  });

  it("draws a new address id on each call", () => {
    const ids = new Set(Array.from({ length: 20 }, () => generateGroupAddressId()));
    expect(ids.size).toBe(20);
  });
});

