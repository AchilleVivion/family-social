import { describe, expect, it } from "vitest";
import { formatWhen, initialsFromName } from "./time";

describe("time helpers", () => {
  it("formats valid timestamps and leaves invalid ones", () => {
    expect(formatWhen(undefined)).toBe("");
    expect(formatWhen("not-a-date")).toBe("not-a-date");
    expect(formatWhen("2026-12-25T12:00:00.000Z")).toMatch(/2026/);
  });

  it("builds initials from names and handles", () => {
    expect(initialsFromName("The Family")).toBe("TH");
    expect(initialsFromName("...")).toBe("FS");
  });
});
