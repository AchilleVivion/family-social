import { describe, expect, it } from "vitest";
import { ATPROTO_SCOPE } from "@/lib/config";
import { GET } from "./route";

describe("GET /oauth-client-metadata.json", () => {
  it("returns loopback client metadata for local requests", async () => {
    const response = await GET(new Request("http://127.0.0.1:3000/oauth-client-metadata.json"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      redirect_uris: ["http://127.0.0.1:3000/api/auth/callback"],
      scope: ATPROTO_SCOPE,
    });
  });
});
