import {
  JoseKey,
  Keyset,
  NodeOAuthClient,
  XrpcHandleResolver,
  AtprotoHandleResolverNode,
  buildAtprotoLoopbackClientMetadata,
  requestLocalLock,
  type HandleResolver,
  type NodeSavedSession,
  type NodeSavedState,
} from "@atproto/oauth-client-node";
import type { OAuthClientMetadataInput } from "@atproto/oauth-client-node";
import {
  ATPROTO_SCOPE,
  clientMetadataUrl,
  isLoopbackHost,
  jwksUrl,
  redirectUriForOrigin,
} from "@/lib/config";
import {
  SESSION_COOKIE,
  STATE_COOKIE,
  clearChunkedCookie,
  decryptJson,
  encryptJson,
  nextCookieJar,
  readChunkedCookie,
  writeChunkedCookie,
  type CookieJar,
} from "./cookies";
import { getPrivateKeyJwk, shouldDisableSsrfProtection } from "./secret";
import type { SavedOAuthSession, SavedOAuthStateMap } from "./session-data";

const STATE_MAX_AGE = 60 * 10;
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

const clients = new Map<string, Promise<NodeOAuthClient>>();

export class FallbackHandleResolver implements HandleResolver {
  constructor(
    private readonly primary: HandleResolver,
    private readonly fallback: HandleResolver,
  ) {}

  async resolve(handle: string, options?: { noCache?: boolean; signal?: AbortSignal }) {
    try {
      const did = await this.primary.resolve(handle, options);
      if (did) return did;
    } catch {
      // Fall through to the public AppView resolver when DNS TXT is unavailable.
    }
    return this.fallback.resolve(handle, options);
  }
}

export function buildClientMetadata(origin: string): OAuthClientMetadataInput {
  const host = new URL(origin).host;
  const redirectUri = redirectUriForOrigin(origin);
  if (isLoopbackHost(host) || origin.startsWith("http://127.0.0.1")) {
    return buildAtprotoLoopbackClientMetadata({
      scope: ATPROTO_SCOPE,
      redirect_uris: [redirectUri as `http://127.0.0.1:${string}`],
    });
  }

  const confidential = Boolean(getPrivateKeyJwk());
  return {
    client_id: clientMetadataUrl(origin),
    client_name: "FamilySocial",
    client_uri: origin,
    redirect_uris: [redirectUri],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope: ATPROTO_SCOPE,
    application_type: "web",
    token_endpoint_auth_method: confidential ? "private_key_jwt" : "none",
    token_endpoint_auth_signing_alg: confidential ? "ES256" : undefined,
    jwks_uri: confidential ? jwksUrl(origin) : undefined,
    dpop_bound_access_tokens: true,
  };
}

async function readStateMap(jar: CookieJar): Promise<SavedOAuthStateMap> {
  const raw = readChunkedCookie(jar, STATE_COOKIE);
  if (!raw) return {};
  return decryptJson<SavedOAuthStateMap>(raw) ?? {};
}

async function writeStateMap(jar: CookieJar, value: SavedOAuthStateMap): Promise<void> {
  if (Object.keys(value).length === 0) {
    clearChunkedCookie(jar, STATE_COOKIE);
    return;
  }
  writeChunkedCookie(jar, STATE_COOKIE, encryptJson(value), STATE_MAX_AGE);
}

export async function readSavedSession(
  jar?: CookieJar,
): Promise<SavedOAuthSession | null> {
  const cookies = jar ?? (await nextCookieJar());
  const raw = readChunkedCookie(cookies, SESSION_COOKIE);
  if (!raw) return null;
  return decryptJson<SavedOAuthSession>(raw);
}

export async function writeSavedSession(
  session: SavedOAuthSession,
  jar?: CookieJar,
): Promise<void> {
  const cookies = jar ?? (await nextCookieJar());
  writeChunkedCookie(cookies, SESSION_COOKIE, encryptJson(session), SESSION_MAX_AGE);
}

export async function clearOAuthCookies(jar?: CookieJar): Promise<void> {
  const cookies = jar ?? (await nextCookieJar());
  clearChunkedCookie(cookies, SESSION_COOKIE);
  clearChunkedCookie(cookies, STATE_COOKIE);
}

export function cookieStateStore() {
  return {
    async get(key: string): Promise<NodeSavedState | undefined> {
      const map = await readStateMap(await nextCookieJar());
      return map[key];
    },
    async set(key: string, value: NodeSavedState): Promise<void> {
      const jar = await nextCookieJar();
      const map = await readStateMap(jar);
      map[key] = value;
      await writeStateMap(jar, map);
    },
    async del(key: string): Promise<void> {
      const jar = await nextCookieJar();
      const map = await readStateMap(jar);
      delete map[key];
      await writeStateMap(jar, map);
    },
  };
}

export function cookieSessionStore() {
  return {
    async get(key: string): Promise<NodeSavedSession | undefined> {
      const saved = await readSavedSession();
      if (!saved || saved.did !== key) return undefined;
      return saved.oauth;
    },
    async set(key: string, value: NodeSavedSession): Promise<void> {
      const current = await readSavedSession();
      await writeSavedSession({
        did: key,
        handle: current?.did === key ? current.handle : key,
        oauth: value,
      });
    },
    async del(key: string): Promise<void> {
      const current = await readSavedSession();
      if (!current || current.did === key) {
        await clearOAuthCookies();
      }
    },
  };
}

async function createClient(origin: string): Promise<NodeOAuthClient> {
  const metadata = buildClientMetadata(origin);
  const privateKey = getPrivateKeyJwk();
  const keyset =
    privateKey && metadata.token_endpoint_auth_method === "private_key_jwt"
      ? new Keyset([await JoseKey.fromJWK(JSON.parse(privateKey) as Record<string, unknown>)])
      : undefined;

  const fetchImpl = globalThis.fetch;
  const primary = new AtprotoHandleResolverNode({
    fetch: fetchImpl,
    safeFetch: shouldDisableSsrfProtection() ? fetchImpl : undefined,
  });

  return new NodeOAuthClient({
    clientMetadata: metadata,
    keyset,
    stateStore: cookieStateStore(),
    sessionStore: cookieSessionStore(),
    requestLock: requestLocalLock,
    handleResolver: new FallbackHandleResolver(
      primary,
      new XrpcHandleResolver("https://bsky.social"),
    ),
    fetch: fetchImpl,
    safeFetch: shouldDisableSsrfProtection() ? fetchImpl : undefined,
  });
}

export async function getOAuthClient(origin: string): Promise<NodeOAuthClient> {
  const cached = clients.get(origin);
  if (cached) return cached;
  const created = createClient(origin);
  clients.set(origin, created);
  return created;
}

export async function getClientJwks(): Promise<{ keys: unknown[] }> {
  const privateKey = getPrivateKeyJwk();
  if (!privateKey) return { keys: [] };
  const key = await JoseKey.fromJWK(JSON.parse(privateKey) as Record<string, unknown>);
  return { keys: [key.publicJwk] };
}
