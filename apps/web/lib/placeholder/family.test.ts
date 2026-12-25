import { describe, expect, it } from "vitest";
import {
  groupById,
  groups,
  messagesForGroup,
  momentsForGroup,
} from "./family";

describe("placeholder family data", () => {
  it("includes The Family and two side-of-family groups", () => {
    expect(groups.map((group) => group.name)).toEqual([
      "The Family",
      "Mom's side",
      "Dad's side",
    ]);
  });

  it("returns group-scoped moments and messages", () => {
    expect(groupById("family").memberCount).toBeGreaterThan(0);
    expect(momentsForGroup("maternal").every((m) => m.groupId === "maternal")).toBe(
      true,
    );
    expect(messagesForGroup("paternal").length).toBeGreaterThan(3);
  });

  it("rejects an unknown group id", () => {
    expect(() => groupById("unknown" as "family")).toThrow(/Unknown placeholder group/);
  });
});
