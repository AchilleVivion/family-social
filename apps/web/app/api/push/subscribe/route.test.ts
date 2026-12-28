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
vi.mock("@/lib/push/subscription", async () => {
  const actual = await vi.importActual<typeof import("@/lib/push/subscription")>(
    "@/lib/push/subscription",
  );
  return {
    ...actual,
    savePushSubscription: vi.fn(),
    deletePushSubscription: vi.fn(),
  };
});

import { requireMemberSession } from "@/lib/atproto/session";
import { pushIsConfigured } from "@/lib/push/config";
import { deletePushSubscription, savePushSubscription } from "@/lib/push/subscription";
import { DELETE, POST } from "./route";

const subscription = {
  endpoint: "https://push.example/device-1",
  keys: { p256dh: "p256", auth: "auth" },
};

describe("/api/push/subscribe", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireMemberSession).mockResolvedValue({ did: "did:plc:me" } as never);
  });

  it("refuses to save when push is not configured", async () => {
    vi.mocked(pushIsConfigured).mockReturnValue(false);
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subscription),
      }),
    );
    expect(response.status).toBe(503);
  });

  it("saves a valid subscription", async () => {
    vi.mocked(pushIsConfigured).mockReturnValue(true);
    vi.mocked(savePushSubscription).mockResolvedValue();
    const response = await POST(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subscription),
      }),
    );
    expect(response.status).toBe(200);
    expect(savePushSubscription).toHaveBeenCalled();
  });

  it("rejects an invalid subscription and reports save failures", async () => {
    vi.mocked(pushIsConfigured).mockReturnValue(true);
    const bad = await POST(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(bad.status).toBe(400);
    vi.mocked(savePushSubscription).mockRejectedValue(new Error("pds down"));
    const failed = await POST(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subscription),
      }),
    );
    expect(failed.status).toBe(500);
  });

  it("deletes a subscription", async () => {
    vi.mocked(deletePushSubscription).mockResolvedValue();
    const missing = await DELETE(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(missing.status).toBe(400);
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("rejects a delete request without a readable body", async () => {
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    );
    expect(response.status).toBe(400);
  });

  it("reports delete failures", async () => {
    vi.mocked(deletePushSubscription).mockRejectedValue(new Error("pds down"));
    const response = await DELETE(
      new Request("http://127.0.0.1:3000/api/push/subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }),
    );
    expect(response.status).toBe(500);
  });
});
