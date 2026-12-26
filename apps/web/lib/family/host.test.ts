import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JoseKey } from "@atproto/oauth-client-node";
import {
  getGroupAuth,
  groupSpaceProcedure,
  groupSpaceQuery,
  groupUploadBlob,
  hostBlob,
  hostGroupImage,
  hostProcedure,
  hostQuery,
  requireGroupHostUrl,
  resolveHostHandle,
} from "./host";

vi.mock("@/lib/atproto/session", () => ({
  getServiceAuthToken: vi.fn().mockResolvedValue("svc-token"),
}));

const session = { did: "did:plc:abc" } as never;

function dpopClaims(init: RequestInit | undefined): Record<string, unknown> {
  const headers = new Headers(init?.headers);
  const proof = headers.get("dpop") ?? "";
  return JSON.parse(
    Buffer.from(proof.split(".")[1] ?? "", "base64url").toString(),
  ) as Record<string, unknown>;
}

describe("group host client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL;
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV;
  });

  it("requires a configured host URL", () => {
    expect(() => requireGroupHostUrl()).toThrow(/NEXT_PUBLIC_GROUP_HOST_URL/);
  });

  it("resolves a group handle on the host", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ did: "did:plc:group" }), { status: 200 }),
      ),
    );
    await expect(resolveHostHandle("dm-abcd.family-social-group-host.fly.dev")).resolves.toBe(
      "did:plc:group",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("missing", { status: 400 })),
    );
    await expect(resolveHostHandle("missing.example")).resolves.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 })),
    );
    await expect(resolveHostHandle("empty.example")).resolves.toBeNull();
  });

  it("queries the host with service auth", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV =
      "https://family-social-group-host.fly.dev";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ groups: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      hostQuery(session, "org.atgrp.internal.getActorGroups", {
        actor: "did:plc:abc",
      }),
    ).resolves.toEqual({ groups: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://family-social-group-host.fly.dev/xrpc/org.atgrp.internal.getActorGroups?actor=did%3Aplc%3Aabc",
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: "Bearer svc-token" }),
      }),
    );
  });

  it("surfaces host XRPC errors", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "NotAllowed", message: "founders only" }), {
          status: 403,
        }),
      ),
    );
    await expect(
      hostProcedure(session, "org.atgrp.internal.createGroup", {}),
    ).rejects.toMatchObject({ code: "NotAllowed", message: "founders only" });
  });

  it("fetches a Space blob with service auth", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    const fetchMock = vi.fn().mockResolvedValue(new Response("img", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await hostBlob(session, {
      group: "did:plc:abc",
      space: "at:space/did:plc:abc/social.grain.group.pool/self",
      repo: "did:plc:me",
      cid: "bafy",
    });
    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("getSpaceBlob");
  });

  it("mints a group token with a DPoP proof", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    const key = await JoseKey.generate(["ES256"], "host-dpop");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          did: "did:plc:abc",
          accessJwt: "group-token",
          pds: "https://family-social-group-host.fly.dev",
          collections: ["*"],
          expiresAt: "2026-12-25T20:00:00.000Z",
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      getGroupAuth(
        { did: "did:plc:me", dpopJwk: key.privateJwk } as never,
        "did:plc:abc",
        "at:space/did:plc:abc/social.grain.group.pool/self",
      ),
    ).resolves.toMatchObject({ accessJwt: "group-token" });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer svc-token");
    expect(dpopClaims(init).ath).toBeUndefined();
  });

  it("creates a Space with the group token", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    const key = await JoseKey.generate(["ES256K"], "host-dpop");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            did: "did:plc:abc",
            accessJwt: "group-token",
            pds: "https://family-social-group-host.fly.dev/",
            collections: ["*"],
            expiresAt: "2026-12-25T20:00:00.000Z",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ space: "at:space/did:plc:abc/social.grain.group.pool/self" }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      groupSpaceProcedure(
        { did: "did:plc:me", dpopJwk: key.privateJwk } as never,
        "did:plc:abc",
        "at:space/did:plc:abc/social.grain.group.pool/self",
        "com.atproto.space.createSpace",
        { spaceType: "social.grain.group.pool", skey: "self" },
      ),
    ).resolves.toMatchObject({ space: expect.stringContaining("social.grain.group.pool") });
    const createInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    const createHeaders = new Headers(createInit.headers);
    expect(createHeaders.get("authorization")).toBe("DPoP group-token");
    expect(dpopClaims(createInit).ath).toBe(
      createHash("sha256").update("group-token").digest("base64url"),
    );
  });

  it("reads a Space record with the group token", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    const key = await JoseKey.generate(["ES256"], "host-dpop");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            did: "did:plc:abc",
            accessJwt: "group-token",
            pds: "https://family-social-group-host.fly.dev/",
            collections: ["org.atgrp.role"],
            expiresAt: "2026-12-25T20:00:00.000Z",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uri: "at://did:plc:abc/org.atgrp.role/member",
            cid: "bafy",
            value: { displayName: "Member" },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      groupSpaceQuery(
        { did: "did:plc:me", dpopJwk: key.privateJwk } as never,
        "did:plc:abc",
        "at:space/did:plc:abc/org.atgrp.members/self",
        "com.atproto.space.getRecord",
        {
          space: "at:space/did:plc:abc/org.atgrp.members/self",
          repo: "did:plc:abc",
          collection: "org.atgrp.role",
          rkey: "member",
        },
      ),
    ).resolves.toMatchObject({ value: { displayName: "Member" } });
    const readUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(readUrl).toContain("com.atproto.space.getRecord");
    expect(readUrl).toContain("rkey=member");
    const readInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(new Headers(readInit.headers).get("authorization")).toBe("DPoP group-token");
    expect(dpopClaims(readInit).ath).toBe(
      createHash("sha256").update("group-token").digest("base64url"),
    );
  });

  it("reads a group image from the host", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    const fetchMock = vi.fn().mockResolvedValue(new Response("img", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await hostGroupImage("did:plc:abc", "bafy");
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://family-social-group-host.fly.dev/img/did%3Aplc%3Aabc/bafy",
      expect.objectContaining({ headers: { accept: "image/*" } }),
    );
  });

  it("uploads a group blob with the group token", async () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL =
      "https://family-social-group-host.fly.dev";
    const key = await JoseKey.generate(["ES256"], "host-dpop");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              did: "did:plc:abc",
              accessJwt: "group-token",
              pds: "https://family-social-group-host.fly.dev/",
              collections: ["org.atgrp.about"],
              expiresAt: "2026-12-25T20:00:00.000Z",
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ blob: { ref: { $link: "bafy" } } }), { status: 200 }),
        ),
    );
    await expect(
      groupUploadBlob(
        { did: "did:plc:me", dpopJwk: key.privateJwk } as never,
        "did:plc:abc",
        "at:space/did:plc:abc/org.atgrp.meta/self",
        Buffer.from("img"),
        "image/png",
      ),
    ).resolves.toEqual({ ref: { $link: "bafy" } });
  });
});
