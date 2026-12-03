import { describe, expect, it } from "vitest";
import {
  beginAtprotoOAuth,
  beginGroupOAuth,
  completeAtprotoOAuth,
} from "./oauth";

describe("ATProto OAuth stubs", () => {
  it("beginAtprotoOAuth returns a not-wired error", async () => {
    const result = await beginAtprotoOAuth({
      handleOrDid: "alice.test",
      redirectUri: "http://localhost:3000/api/auth/callback",
      state: "test-state",
    });
    expect(result).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("not wired"),
      }),
    );
  });

  it("completeAtprotoOAuth returns a not-implemented error", async () => {
    const result = await completeAtprotoOAuth({
      code: "code",
      state: "state",
    });
    expect(result).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("not implemented"),
      }),
    );
  });

  it("beginGroupOAuth returns a not-wired error", async () => {
    const result = await beginGroupOAuth({
      groupHostUrl: "https://groups.example.com",
      memberDid: "did:plc:example",
    });
    expect(result).toEqual(
      expect.objectContaining({
        error: expect.stringContaining("not wired"),
      }),
    );
  });
});
