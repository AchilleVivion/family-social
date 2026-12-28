import { describe, expect, it } from "vitest";
import { decryptPushSecret, encryptPushSecret } from "./crypto";

describe("push secret encryption", () => {
  it("round-trips a subscription payload", () => {
    const plain = JSON.stringify({ endpoint: "https://push.example/abc" });
    const encrypted = encryptPushSecret(plain);
    expect(encrypted.startsWith("v1.")).toBe(true);
    expect(encrypted).not.toContain("push.example");
    expect(decryptPushSecret(encrypted)).toBe(plain);
  });

  it("rejects a tampered payload", () => {
    expect(decryptPushSecret("nope")).toBeNull();
    expect(decryptPushSecret("v1.a.b.c")).toBeNull();
  });
});
