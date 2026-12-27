/** Bluesky public PDS used as the default home for a new FamilySocial account. */
export const BSKY_PDS_URL = "https://bsky.social";

const AUTHORIZATION_SERVER_METADATA_PATH =
  "/.well-known/oauth-authorization-server";

/**
 * True only when the PDS authorization-server metadata lists prompt=create.
 * A failed fetch is treated as "not advertised" so login can still start
 * without forcing a registration prompt the host may reject.
 */
export async function pdsAdvertisesCreatePrompt(
  pdsUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const metadataUrl = new URL(AUTHORIZATION_SERVER_METADATA_PATH, pdsUrl);
    const response = await fetchImpl(metadataUrl, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) return false;
    const data = (await response.json()) as {
      prompt_values_supported?: unknown;
    };
    return (
      Array.isArray(data.prompt_values_supported) &&
      data.prompt_values_supported.includes("create")
    );
  } catch {
    return false;
  }
}
