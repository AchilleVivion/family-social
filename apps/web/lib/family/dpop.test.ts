import { afterEach, describe, expect, it, vi } from "vitest";
import { JoseKey } from "@atproto/oauth-client-node";
import { createDpopProof, fetchWithDpop } from "./dpop";

describe("DPoP helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a proof bound to the method and URL", async () => {
    const key = await JoseKey.generate(["ES256"], "family-dpop");
    const proof = await createDpopProof({
      dpopJwk: key.privateJwk as Record<string, unknown>,
      method: "POST",
      url: "https://family-social-group-host.fly.dev/xrpc/org.atgrp.internal.getGroupAuth?x=1",
      nonce: "n1",
      accessToken: "token",
    });
    expect(proof.split(".")).toHaveLength(3);
  });

  it("retries once when the host asks for a DPoP nonce", async () => {
    const key = await JoseKey.generate(["ES256"], "family-dpop");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "use_dpop_nonce" }), {
          status: 401,
          headers: { "dpop-nonce": "abc", "www-authenticate": "DPoP use_dpop_nonce" },
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchWithDpop({
      dpopJwk: key.privateJwk as Record<string, unknown>,
      url: "https://example.test/xrpc/org.atgrp.internal.getGroupAuth",
      accessToken: "group-token",
      scheme: "DPoP",
      init: { method: "POST" },
    });
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry when the host returns a normal error", async () => {
    const key = await JoseKey.generate(["ES256"], "family-dpop");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const response = await fetchWithDpop({
      dpopJwk: key.privateJwk as Record<string, unknown>,
      url: "https://example.test/xrpc/com.atproto.space.createSpace",
    });
    expect(response.status).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
