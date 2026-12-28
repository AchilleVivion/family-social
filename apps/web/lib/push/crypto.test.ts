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

  it("rejects a shorter authentication tag", () => {
    const encrypted = encryptPushSecret("ok");
    const [prefix, iv, tag, ciphertext] = encrypted.split(".");
    const shortTag = Buffer.from(tag ?? "", "base64url").subarray(0, 8).toString("base64url");
    expect(decryptPushSecret([prefix, iv, shortTag, ciphertext].join("."))).toBeNull();
  });

  it("rejects a payload whose ciphertext no longer matches the tag", () => {
    const encrypted = encryptPushSecret("ok");
    const [prefix, iv, tag, ciphertext] = encrypted.split(".");
    const bytes = Buffer.from(ciphertext ?? "", "base64url");
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    expect(decryptPushSecret([prefix, iv, tag, bytes.toString("base64url")].join("."))).toBeNull();
  });
});
