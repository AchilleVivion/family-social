import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: vi.fn(async () => undefined) };
});

import { GET } from "./route";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("GET /api/push/vapid", () => {
  it("hides keys when push is not configured", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    const response = await GET();
    await expect(response.json()).resolves.toEqual({ configured: false, publicKey: null });
  });

  it("returns the public key when push is configured", async () => {
    process.env.VAPID_PUBLIC_KEY = "public-key";
    process.env.VAPID_PRIVATE_KEY = "private-key";
    process.env.VAPID_SUBJECT = "mailto:family@example.com";
    const response = await GET();
    await expect(response.json()).resolves.toEqual({
      configured: true,
      publicKey: "public-key",
    });
  });
});
