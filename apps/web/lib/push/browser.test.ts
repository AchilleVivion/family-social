import { describe, expect, it } from "vitest";
import { isIosDevice, isStandaloneDisplay, urlBase64ToUint8Array } from "./browser";

describe("phone install helpers", () => {
  it("detects iPhone and iPad home-screen devices", () => {
    expect(isIosDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "iPhone", 5)).toBe(
      true,
    );
    expect(isIosDevice("Mozilla/5.0 (Linux; Android 14)", "Linux armv8l", 5)).toBe(false);
    expect(isIosDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe(true);
  });

  it("detects a standalone home-screen window", () => {
    expect(isStandaloneDisplay(() => ({ matches: true }), false)).toBe(true);
    expect(isStandaloneDisplay(() => ({ matches: false }), true)).toBe(true);
    expect(isStandaloneDisplay(() => ({ matches: false }), false)).toBe(false);
  });

  it("decodes a URL-safe VAPID public key", () => {
    const bytes = urlBase64ToUint8Array("AQID");
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
  });
});
