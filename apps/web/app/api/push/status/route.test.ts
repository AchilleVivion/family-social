import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: vi.fn(async () => undefined) };
});
vi.mock("@/lib/atproto/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atproto/session")>(
    "@/lib/atproto/session",
  );
  return { ...actual, requireMemberSession: vi.fn() };
});
vi.mock("@/lib/push/config", () => ({
  pushIsConfigured: vi.fn(),
}));
vi.mock("@/lib/push/subscription", () => ({
  listOwnPushSubscriptions: vi.fn(),
}));

import { requireMemberSession } from "@/lib/atproto/session";
import { pushIsConfigured } from "@/lib/push/config";
import { listOwnPushSubscriptions } from "@/lib/push/subscription";
import { GET } from "./route";

describe("GET /api/push/status", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("reports when this device is subscribed", async () => {
    vi.mocked(pushIsConfigured).mockReturnValue(true);
    vi.mocked(listOwnPushSubscriptions).mockResolvedValue([
      { endpoint: "https://push.example/1", keys: { p256dh: "a", auth: "b" } },
    ]);
    const response = await GET(new Request("http://127.0.0.1:3000/api/push/status"));
    await expect(response.json()).resolves.toEqual({ configured: true, subscribed: true });
  });

  it("keeps going when subscriptions cannot be read", async () => {
    vi.mocked(pushIsConfigured).mockReturnValue(true);
    vi.mocked(listOwnPushSubscriptions).mockRejectedValue(new Error("pds down"));
    const response = await GET(new Request("http://127.0.0.1:3000/api/push/status"));
    await expect(response.json()).resolves.toEqual({ configured: true, subscribed: false });
  });

  it("reports an unconfigured server", async () => {
    vi.mocked(pushIsConfigured).mockReturnValue(false);
    const response = await GET(new Request("http://127.0.0.1:3000/api/push/status"));
    await expect(response.json()).resolves.toEqual({ configured: false, subscribed: false });
  });

  it("requires a signed-in session", async () => {
    const { AuthRequiredError } = await import("@/lib/atproto/session");
    vi.mocked(requireMemberSession).mockRejectedValue(new AuthRequiredError());
    const response = await GET(new Request("http://127.0.0.1:3000/api/push/status"));
    expect(response.status).toBe(401);
  });
});
