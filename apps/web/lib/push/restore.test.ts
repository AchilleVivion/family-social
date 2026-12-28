import { afterEach, describe, expect, it, vi } from "vitest";
import { restorePhonePush } from "./restore";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("restorePhonePush", () => {
  it("re-saves a granted browser subscription", async () => {
    const register = vi.fn(async () => ({}));
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const notification = { permission: "granted" };
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("PushManager", function PushManager() {});
    vi.stubGlobal("window", {
      Notification: notification,
      PushManager: function PushManager() {},
      matchMedia: () => ({ matches: false }),
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Linux; Android 14)",
      platform: "Linux",
      maxTouchPoints: 5,
      standalone: false,
      serviceWorker: {
        register,
        ready: Promise.resolve({
          pushManager: {
            getSubscription: async () => ({
              toJSON: () => ({
                endpoint: "https://push.example/device-1",
                keys: { p256dh: "p256", auth: "auth" },
              }),
            }),
          },
        }),
      },
    });

    await restorePhonePush();
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/push/subscribe",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("does not subscribe an iPhone that is not on the home screen", async () => {
    const register = vi.fn();
    const notification = { permission: "granted" };
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("PushManager", function PushManager() {});
    vi.stubGlobal("window", {
      Notification: notification,
      matchMedia: () => ({ matches: false }),
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
      standalone: false,
      serviceWorker: { register, ready: Promise.resolve({}) },
    });
    await restorePhonePush();
    expect(register).not.toHaveBeenCalled();
  });
});
