import type { OAuthSession } from "@atproto/oauth-client-node";
import { originFromRequest, sessionHasRequiredScopes } from "@/lib/config";
import { getOAuthClient, readSavedSession } from "./client";
import type { SignedInProfile } from "./session-data";

export type MemberSession = SignedInProfile & {
  oauth: OAuthSession;
  dpopJwk: Record<string, unknown>;
  scope: string;
};

export class AuthRequiredError extends Error {
  status = 401;
  constructor(message = "Sign in to load family data.") {
    super(message);
    this.name = "AuthRequiredError";
  }
}

export class ScopeError extends Error {
  status = 403;
  constructor(
    message = "Sign out and sign in again so FamilySocial can use group Spaces and messages.",
  ) {
    super(message);
    this.name = "ScopeError";
  }
}

export async function restoreMemberSession(
  origin: string,
): Promise<MemberSession | null> {
  const saved = await readSavedSession();
  if (!saved?.did || !saved.handle) return null;
  const client = await getOAuthClient(origin);
  const oauth = await client.restore(saved.did);
  const token = await oauth.getTokenInfo();
  const dpopJwk = (saved.oauth as { dpopJwk?: Record<string, unknown> }).dpopJwk;
  if (!dpopJwk) {
    throw new AuthRequiredError("The saved session is missing its DPoP key.");
  }
  return {
    did: saved.did,
    handle: saved.handle,
    oauth,
    dpopJwk,
    scope: String(token.scope ?? ""),
  };
}

export async function requireMemberSession(request: Request): Promise<MemberSession> {
  const session = await restoreMemberSession(originFromRequest(request));
  if (!session) throw new AuthRequiredError();
  if (!sessionHasRequiredScopes(session.scope)) {
    throw new ScopeError();
  }
  return session;
}

export async function pdsJson<T>(
  session: MemberSession,
  path: `/${string}`,
  init?: RequestInit,
): Promise<T> {
  const response = await session.oauth.fetchHandler(path, init);
  const text = await response.text();
  const data = text ? (JSON.parse(text) as T & { error?: string; message?: string }) : ({} as T);
  if (!response.ok) {
    const message =
      (data as { message?: string; error?: string }).message ||
      (data as { error?: string }).error ||
      `PDS request failed (${response.status})`;
    throw Object.assign(new Error(message), {
      code: (data as { error?: string }).error,
      status: response.status,
    });
  }
  return data;
}

export async function getServiceAuthToken(
  session: MemberSession,
  aud: string,
  lxm: string,
): Promise<string> {
  const params = new URLSearchParams({ aud, lxm });
  const data = await pdsJson<{ token: string }>(
    session,
    `/xrpc/com.atproto.server.getServiceAuth?${params.toString()}`,
  );
  if (!data.token) {
    throw new Error("The PDS did not return a service auth token.");
  }
  return data.token;
}
