import { describe, expect, it, vi } from "vitest";
import { BSKY_PDS_URL, pdsAdvertisesCreatePrompt } from "./pds-metadata";

describe("pdsAdvertisesCreatePrompt", () => {
  it("is true when authorization-server metadata lists create", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      Response.json({
        issuer: BSKY_PDS_URL,
        prompt_values_supported: ["none", "login", "consent", "create"],
      }),
    );

    await expect(
      pdsAdvertisesCreatePrompt(BSKY_PDS_URL, fetchImpl as unknown as typeof fetch),
    ).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      new URL("/.well-known/oauth-authorization-server", BSKY_PDS_URL),
      { headers: { accept: "application/json" } },
    );
  });

  it("is false when create is missing from prompt_values_supported", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      Response.json({
        prompt_values_supported: ["none", "login", "consent"],
      }),
    );

    await expect(
      pdsAdvertisesCreatePrompt(BSKY_PDS_URL, fetchImpl as unknown as typeof fetch),
    ).resolves.toBe(false);
  });

  it("is false when metadata cannot be read", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("nope", { status: 503 }));
    await expect(
      pdsAdvertisesCreatePrompt(BSKY_PDS_URL, fetchImpl as unknown as typeof fetch),
    ).resolves.toBe(false);

    fetchImpl.mockRejectedValue(new Error("offline"));
    await expect(
      pdsAdvertisesCreatePrompt(BSKY_PDS_URL, fetchImpl as unknown as typeof fetch),
    ).resolves.toBe(false);
  });
});
