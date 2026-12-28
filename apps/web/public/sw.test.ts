import { beforeAll, describe, expect, it, vi } from "vitest";

type Listener = (event: Record<string, unknown>) => void;

const listeners = new Map<string, Listener>();
const showNotification = vi.fn(async () => undefined);
const navigate = vi.fn(async () => undefined);
const focus = vi.fn(async () => undefined);
const openWindow = vi.fn(async () => undefined);
const matchAll = vi.fn(async () => [] as Array<{ focus?: typeof focus; navigate?: typeof navigate }>);
const skipWaiting = vi.fn(async () => undefined);
const claim = vi.fn(async () => undefined);

beforeAll(async () => {
  vi.stubGlobal("self", {
    addEventListener(type: string, listener: Listener) {
      listeners.set(type, listener);
    },
    skipWaiting,
    clients: { claim, matchAll, openWindow },
    registration: { showNotification },
  });
  // The service worker is a classic script, not an ES module.
  await import(/* @vite-ignore */ "./sw.js" as string);
});

describe("phone service worker", () => {
  it("claims clients and leaves page requests on the network", async () => {
    const waitUntil = vi.fn();
    listeners.get("install")?.({ waitUntil });
    expect(waitUntil).toHaveBeenCalled();
    await waitUntil.mock.calls[0]?.[0];
    expect(skipWaiting).toHaveBeenCalled();
    listeners.get("activate")?.({ waitUntil });
    await waitUntil.mock.calls[1]?.[0];
    expect(claim).toHaveBeenCalled();
    expect(() => listeners.get("fetch")?.({})).not.toThrow();
  });

  it("shows a phone notification from a push payload", async () => {
    const waitUntil = vi.fn();
    listeners.get("push")?.({
      data: { json: () => ({ title: "Priya", body: "Picnic?", url: "/messages" }) },
      waitUntil,
    });
    await waitUntil.mock.calls[0]?.[0];
    expect(showNotification).toHaveBeenCalledWith(
      "Priya",
      expect.objectContaining({ body: "Picnic?", data: { url: "/messages" } }),
    );
  });

  it("falls back when the push payload is missing or not JSON", async () => {
    const waitUntil = vi.fn();
    listeners.get("push")?.({ data: null, waitUntil });
    await waitUntil.mock.calls[0]?.[0];
    expect(showNotification).toHaveBeenCalledWith(
      "FamilySocial",
      expect.objectContaining({ body: "You have a new family update." }),
    );

    listeners.get("push")?.({
      data: {
        json: () => {
          throw new Error("not json");
        },
        text: () => "Plain update",
      },
      waitUntil,
    });
    await waitUntil.mock.calls[1]?.[0];
    expect(showNotification).toHaveBeenLastCalledWith(
      "FamilySocial",
      expect.objectContaining({ body: "Plain update" }),
    );

    listeners.get("push")?.({
      data: {
        json: () => {
          throw new Error("not json");
        },
        text: () => "",
      },
      waitUntil,
    });
    await waitUntil.mock.calls[2]?.[0];

    listeners.get("push")?.({
      data: { json: () => ({ title: "", body: "", url: "" }) },
      waitUntil,
    });
    await waitUntil.mock.calls[3]?.[0];
    expect(showNotification).toHaveBeenLastCalledWith(
      "FamilySocial",
      expect.objectContaining({ body: "You have a new family update.", data: { url: "/" } }),
    );
  });

  it("opens the matching window when a notification is tapped", async () => {
    const waitUntil = vi.fn();
    const close = vi.fn();
    matchAll.mockResolvedValueOnce([{ focus, navigate }]);
    listeners.get("notificationclick")?.({
      notification: { close, data: { url: "/messages" } },
      waitUntil,
    });
    await waitUntil.mock.calls[0]?.[0];
    expect(close).toHaveBeenCalled();
    expect(focus).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/messages");

    matchAll.mockResolvedValueOnce([{ focus }]);
    listeners.get("notificationclick")?.({
      notification: { close, data: {} },
      waitUntil,
    });
    await waitUntil.mock.calls[1]?.[0];

    matchAll.mockResolvedValueOnce([{}]);
    listeners.get("notificationclick")?.({
      notification: { close, data: { url: "/messages" } },
      waitUntil,
    });
    await waitUntil.mock.calls[2]?.[0];
    expect(openWindow).toHaveBeenCalledWith("/messages");

    matchAll.mockResolvedValueOnce([]);
    listeners.get("notificationclick")?.({
      notification: { close, data: null },
      waitUntil,
    });
    await waitUntil.mock.calls[3]?.[0];
    expect(openWindow).toHaveBeenCalledWith("/");

    const worker = globalThis as typeof globalThis & {
      self: { clients: { openWindow?: typeof openWindow } };
    };
    worker.self.clients.openWindow = undefined;
    matchAll.mockResolvedValueOnce([]);
    listeners.get("notificationclick")?.({
      notification: { close, data: { url: "/" } },
      waitUntil,
    });
    await waitUntil.mock.calls[4]?.[0];
  });
});
