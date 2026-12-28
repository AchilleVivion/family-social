import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn(),
}));
vi.mock("@/lib/family/space-access", () => ({
  publicRepoQuery: vi.fn(),
}));

import { pdsJson } from "@/lib/atproto/session";
import { publicRepoQuery } from "@/lib/family/space-access";
import { encryptPushSecret } from "./crypto";
import {
  deletePushSubscription,
  listOwnPushSubscriptions,
  listPushSubscriptionsForDid,
  parsePushSubscription,
  pushSubscriptionKey,
  savePushSubscription,
} from "./subscription";

const session = { did: "did:plc:me" } as never;
const subscription = {
  endpoint: "https://push.example/device-1",
  keys: { p256dh: "p256", auth: "auth" },
};

describe("push subscriptions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("accepts only https browser subscriptions", () => {
    expect(parsePushSubscription(subscription)).toEqual(subscription);
    expect(parsePushSubscription({ endpoint: "http://insecure", keys: subscription.keys })).toBeNull();
    expect(parsePushSubscription(null)).toBeNull();
    expect(parsePushSubscription({ endpoint: "https://push.example/x" })).toBeNull();
    expect(parsePushSubscription({ endpoint: "https://push.example/x", keys: { p256dh: "p256" } })).toBeNull();
    expect(parsePushSubscription({ endpoint: 1, keys: subscription.keys })).toBeNull();
    expect(pushSubscriptionKey(subscription.endpoint)).toMatch(/^[0-9a-f]{24}$/);
  });

  it("saves an encrypted subscription on the member PDS", async () => {
    vi.mocked(pdsJson).mockResolvedValue({});
    await savePushSubscription(session, subscription);
    expect(pdsJson).toHaveBeenCalledWith(
      session,
      "/xrpc/com.atproto.repo.putRecord",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(String(vi.mocked(pdsJson).mock.calls[0]?.[2]?.body));
    expect(body.collection).toBe("social.familysocial.push.subscription");
    expect(body.record.ciphertext).toMatch(/^v1\./);
    expect(JSON.stringify(body)).not.toContain(subscription.endpoint);
  });

  it("reads and decrypts stored subscriptions", async () => {
    vi.mocked(pdsJson).mockResolvedValue({
      records: [
        { uri: "at://1", value: { ciphertext: encryptPushSecret(JSON.stringify(subscription)) } },
        { uri: "at://2", value: { ciphertext: "bad" } },
      ],
    });
    await expect(listOwnPushSubscriptions(session)).resolves.toEqual([subscription]);
    vi.mocked(pdsJson).mockResolvedValue({});
    await expect(listOwnPushSubscriptions(session)).resolves.toEqual([]);
  });

  it("pages stored subscriptions and ignores undecodable records", async () => {
    vi.mocked(pdsJson)
      .mockResolvedValueOnce({
        records: [
          { uri: "at://1", value: {} },
          { uri: "at://2", value: { ciphertext: encryptPushSecret("not-json") } },
          { uri: "at://3", value: { ciphertext: encryptPushSecret(JSON.stringify({ endpoint: "nope" })) } },
        ],
        cursor: "next",
      })
      .mockResolvedValueOnce({
        records: [{ uri: "at://4", value: { ciphertext: encryptPushSecret(JSON.stringify(subscription)) } }],
      });
    await expect(listOwnPushSubscriptions(session)).resolves.toEqual([subscription]);
  });

  it("returns no remote subscriptions when the other PDS cannot be read", async () => {
    vi.mocked(publicRepoQuery).mockRejectedValue(new Error("down"));
    await expect(listPushSubscriptionsForDid("did:plc:them")).resolves.toEqual([]);
  });

  it("lists remote subscriptions and deletes one by endpoint", async () => {
    vi.mocked(publicRepoQuery).mockResolvedValue({
      records: [{ uri: "at://1", value: { ciphertext: encryptPushSecret(JSON.stringify(subscription)) } }],
    });
    await expect(listPushSubscriptionsForDid("did:plc:them")).resolves.toEqual([subscription]);
    vi.mocked(pdsJson).mockResolvedValue({});
    await expect(deletePushSubscription(session, "  ")).rejects.toThrow(/subscription/);
    await deletePushSubscription(session, subscription.endpoint);
    expect(pdsJson).toHaveBeenCalledWith(
      session,
      "/xrpc/com.atproto.repo.deleteRecord",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
