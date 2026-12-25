import { describe, expect, it } from "vitest";
import {
  clearChunkedCookie,
  decryptJson,
  encryptJson,
  readChunkedCookie,
  writeChunkedCookie,
  type CookieJar,
} from "./cookies";

function memoryJar(): CookieJar & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get(name) {
      return data.get(name);
    },
    set(name, value) {
      data.set(name, value);
    },
    delete(name) {
      data.delete(name);
    },
  };
}

describe("encrypted cookies", () => {
  it("round-trips JSON and rejects tampering", () => {
    const payload = encryptJson({ did: "did:plc:abc" }, "test-secret");
    expect(decryptJson(payload, "test-secret")).toEqual({ did: "did:plc:abc" });
    expect(decryptJson(`${payload}x`, "test-secret")).toBeNull();
  });

  it("splits large payloads across cookie chunks", () => {
    const jar = memoryJar();
    const value = "a".repeat(8000);
    writeChunkedCookie(jar, "fs_oauth_session", value, 60);
    expect(jar.data.has("fs_oauth_session.0")).toBe(true);
    expect(jar.data.has("fs_oauth_session.1")).toBe(true);
    expect(readChunkedCookie(jar, "fs_oauth_session")).toBe(value);
    clearChunkedCookie(jar, "fs_oauth_session");
    expect(readChunkedCookie(jar, "fs_oauth_session")).toBeNull();
  });

  it("reads a legacy unchunked cookie and rejects oversized writes", () => {
    const jar = memoryJar();
    jar.set("fs_oauth_session", "legacy", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
    expect(readChunkedCookie(jar, "fs_oauth_session")).toBe("legacy");
    expect(() => writeChunkedCookie(jar, "fs_oauth_session", "", 60)).toThrow(
      /too large/,
    );
    expect(() =>
      writeChunkedCookie(jar, "fs_oauth_session", "a".repeat(3500 * 9), 60),
    ).toThrow(/too large/);
  });
});
