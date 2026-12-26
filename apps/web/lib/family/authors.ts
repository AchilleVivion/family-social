import { resolveHandleForDid } from "@/lib/atproto/identity";

export async function authorName(
  did: string,
  cache: Map<string, string>,
): Promise<string> {
  const cached = cache.get(did);
  if (cached) return cached;
  const handle = (await resolveHandleForDid(did)) ?? did;
  cache.set(did, handle);
  return handle;
}
