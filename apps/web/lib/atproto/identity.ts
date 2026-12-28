type DidDocument = {
  alsoKnownAs?: string[];
  service?: { id?: string; type?: string; serviceEndpoint?: unknown }[];
};

const PDS_CACHE_MS = 10 * 60 * 1000;
const pdsCache = new Map<string, { endpoint: string; expires: number }>();

export function clearPdsCache(): void {
  pdsCache.clear();
}

function publicHttpsEndpoint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".internal") ||
      host.startsWith("[") ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      !host.includes(".")
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/** The PDS that hosts `did`, read from its DID document. */
export async function resolvePdsForDid(
  did: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const cached = pdsCache.get(did);
  if (cached && cached.expires > Date.now()) return cached.endpoint;
  let url: string | null = null;
  if (did.startsWith("did:plc:")) url = `https://plc.directory/${encodeURIComponent(did)}`;
  else if (did.startsWith("did:web:")) url = didWebDocumentUrl(did);
  if (!url || !publicHttpsEndpoint(url)) {
    throw new Error(`Could not find the PDS for ${did}.`);
  }
  const response = await fetchImpl(url, {
    headers: { accept: "application/json" },
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Could not find the PDS for ${did}.`);
  const document = (await response.json()) as DidDocument;
  const service = document.service?.find(
    (item) => item.id === "#atproto_pds" || item.id === `${did}#atproto_pds`,
  );
  const endpoint = publicHttpsEndpoint(service?.serviceEndpoint);
  if (!endpoint) throw new Error(`Could not find the PDS for ${did}.`);
  if (pdsCache.size > 500) pdsCache.clear();
  pdsCache.set(did, { endpoint, expires: Date.now() + PDS_CACHE_MS });
  return endpoint;
}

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
