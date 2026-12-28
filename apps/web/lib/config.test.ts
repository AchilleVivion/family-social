import { afterEach, describe, expect, it } from "vitest";
import {
  ATPROTO_SCOPE,
  clientMetadataUrl,
  getGroupHostUrl,
  groupHostDid,
  groupHostServiceDid,
  isLoopbackHost,
  originFromRequest,
  redirectUriForOrigin,
  sessionHasRequiredScopes,
} from "./config";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("OAuth scopes", () => {
  it("requests Space grants and rejects sessions that lack them", () => {
    expect(ATPROTO_SCOPE).toContain("transition:generic");
    expect(ATPROTO_SCOPE).toContain("space:social.grain.group.pool?authority=*");
    expect(ATPROTO_SCOPE).toContain("social.grain.comment");
    expect(ATPROTO_SCOPE).toContain("social.familysocial.moment.reaction");
    expect(ATPROTO_SCOPE).toContain("space:social.kinspaces.community?authority=*");
    expect(ATPROTO_SCOPE).toContain("space:org.atgrp.inbox?authority=self");
    expect(ATPROTO_SCOPE).toContain("manage=create");
    expect(ATPROTO_SCOPE).toContain("space:social.familysocial.contact.chat?authority=*");
    expect(ATPROTO_SCOPE).toContain("space:social.familysocial.contact.inbox?authority=*");
    expect(sessionHasRequiredScopes(ATPROTO_SCOPE)).toBe(true);
    expect(sessionHasRequiredScopes("atproto transition:generic")).toBe(false);
  });
});

describe("group host URL", () => {
  it("prefers the custom domain over the Fly default", () => {
    process.env.NEXT_PUBLIC_GROUP_HOST_URL = "https://groups.example/";
    process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV = "https://family-social-group-host.fly.dev";
    expect(getGroupHostUrl()).toBe("https://groups.example");
  });

  it("falls back to NEXT_PUBLIC_GROUP_HOST_URL_DEV", () => {
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL;
    process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV = "https://family-social-group-host.fly.dev/";
    expect(getGroupHostUrl()).toBe("https://family-social-group-host.fly.dev");
  });

  it("returns null when neither URL is set", () => {
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL;
    delete process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV;
    expect(getGroupHostUrl()).toBeNull();
  });

  it("builds the group-host service DID from the host URL", () => {
    expect(groupHostDid("https://family-social-group-host.fly.dev")).toBe(
      "did:web:family-social-group-host.fly.dev",
    );
    expect(groupHostServiceDid("https://family-social-group-host.fly.dev")).toBe(
      "did:web:family-social-group-host.fly.dev#atgrp",
    );
  });
});

describe("app origin", () => {
  it("normalizes loopback hosts to 127.0.0.1", () => {
    expect(isLoopbackHost("localhost:3000")).toBe(true);
    const origin = originFromRequest(new Request("http://localhost:3000/api/auth/login"));
    expect(origin).toBe("http://127.0.0.1:3000");
    expect(redirectUriForOrigin(origin)).toBe("http://127.0.0.1:3000/api/auth/callback");
  });

  it("uses forwarded Vercel host and proto", () => {
    const origin = originFromRequest(
      new Request("http://internal/api/auth/login", {
        headers: {
          "x-forwarded-host": "family-social.vercel.app",
          "x-forwarded-proto": "https",
        },
      }),
    );
    expect(origin).toBe("https://family-social.vercel.app");
    expect(clientMetadataUrl(origin)).toBe(
      "https://family-social.vercel.app/oauth-client-metadata.json",
    );
  });

  it("uses the Host header and request protocol when unproxied", () => {
    const origin = originFromRequest(
      new Request("https://app.example/api/auth/login", {
        headers: { host: "app.example" },
      }),
    );
    expect(origin).toBe("https://app.example");
  });
});
