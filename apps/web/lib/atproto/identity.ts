type DidDocument = {
  alsoKnownAs?: string[];
};

export async function resolveDidForHandle(
  handle: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const url = `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`;
  const response = await fetchImpl(url, { headers: { accept: "application/json" } });
  if (!response.ok) return null;
  const data = (await response.json()) as { did?: string };
  return data.did?.startsWith("did:") ? data.did : null;
}

export async function resolveHandleForDid(
  did: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const url = did.startsWith("did:web:")
    ? didWebDocumentUrl(did)
    : `https://plc.directory/${encodeURIComponent(did)}`;
  if (!url) return null;

  const response = await fetchImpl(url, { headers: { accept: "application/json" } });
  if (!response.ok) return null;
  const document = (await response.json()) as DidDocument;
  const aka = document.alsoKnownAs?.find((value) => value.startsWith("at://"));
  return aka ? aka.slice("at://".length) : null;
}

function didWebDocumentUrl(did: string): string | null {
  const host = did.slice("did:web:".length).replace(/:/g, "/");
  if (!host) return null;
  return `https://${host}/.well-known/did.json`;
}
