import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: vi.fn(async () => undefined) };
});
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(),
  },
}));
vi.mock("./subscription", () => ({
  listPushSubscriptionsForDid: vi.fn(),
}));

import webpush from "web-push";
import { previewText, resetVapidForTests, sendPushToDid, sendPushToDids } from "./send";
import { listPushSubscriptionsForDid } from "./subscription";

const ORIGINAL_ENV = { ...process.env };
const subscription = {
  endpoint: "https://push.example/device-1",
  keys: { p256dh: "p256", auth: "auth" },
};

describe("push send", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetVapidForTests();
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("shortens a preview", () => {
    expect(previewText("  hello   there ")).toBe("hello there");
    expect(previewText("a".repeat(90)).endsWith("…")).toBe(true);
  });

  it("does not send when VAPID keys are missing", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await sendPushToDid("did:plc:them", { title: "Hi", body: "Hello" });
    expect(listPushSubscriptionsForDid).not.toHaveBeenCalled();
    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it("sends to each stored device", async () => {
    process.env.VAPID_PUBLIC_KEY = "public";
    process.env.VAPID_PRIVATE_KEY = "private";
    process.env.VAPID_SUBJECT = "mailto:family@example.com";
    vi.mocked(listPushSubscriptionsForDid).mockResolvedValue([subscription]);
    vi.mocked(webpush.sendNotification).mockResolvedValue({} as never);
    await sendPushToDids(["did:plc:them", "not-a-did", "did:plc:them"], {
      title: "Priya",
      body: "Picnic?",
    });
    expect(webpush.setVapidDetails).toHaveBeenCalled();
    expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ urgency: "high" }),
    );
    await sendPushToDid("did:plc:them", { title: "Priya", body: "Again", url: "/messages" });
    expect(webpush.setVapidDetails).toHaveBeenCalledTimes(1);
  });

  it("keeps sending when one device fails", async () => {
    process.env.VAPID_PUBLIC_KEY = "public";
    process.env.VAPID_PRIVATE_KEY = "private";
    process.env.VAPID_SUBJECT = "mailto:family@example.com";
    vi.mocked(listPushSubscriptionsForDid).mockResolvedValue([subscription]);
    vi.mocked(webpush.sendNotification).mockRejectedValue(new Error("gone"));
    await expect(sendPushToDid("did:plc:them", { title: "Priya", body: "Picnic?" })).resolves.toBeUndefined();
  });
});
