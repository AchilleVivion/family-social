import { describe, expect, it, vi } from "vitest";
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
    expect(urlBase64ToUint8Array("AQI").length).toBe(2);
  });

  it("uses empty defaults when no browser is present", () => {
    vi.stubGlobal("navigator", undefined);
    vi.stubGlobal("window", undefined);
    expect(isIosDevice()).toBe(false);
    expect(isStandaloneDisplay()).toBe(false);
    expect(isStandaloneDisplay(undefined, false)).toBe(false);
    expect(isIosDevice(undefined, undefined, undefined)).toBe(false);
    vi.unstubAllGlobals();
  });

  it("reads iPhone and standalone defaults from the current browser", () => {
    const originalNavigator = globalThis.navigator;
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5, standalone: true },
    });
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { matchMedia: () => ({ matches: false }) },
    });
    expect(isIosDevice()).toBe(true);
    expect(isStandaloneDisplay()).toBe(true);
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: originalNavigator });
    Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  });
});
