/**
 * ATProto OAuth for FamilySocial.
 *
 * Personal-account login against the member PDS / Bluesky authorization server.
 * Group-host OAuth is a later step and is not used for sign-in.
 *
 * References:
 * - https://atproto.com/specs/oauth
 * - https://www.atmospheregroups.org/build/
 */

import { ATPROTO_SCOPE, getGroupHostUrl } from "@/lib/config";
import {
  clearOAuthCookies,
  getOAuthClient,
  readSavedSession,
  writeSavedSession,
} from "./client";
import { normalizeHandleOrDid } from "./handle";
import { resolveHandleForDid } from "./identity";
import {
  BSKY_PDS_URL,
  pdsAdvertisesCreatePrompt,
} from "./pds-metadata";
import type { SignedInProfile } from "./session-data";

export type AtprotoSession = SignedInProfile & {
  /** Access token stays in the encrypted session cookie, never in page HTML. */
  accessToken?: string;
};

export async function beginAtprotoOAuth(opts: {
  handleOrDid: string;
  redirectUri: string;
  state: string;
}): Promise<{ authorizeUrl: string } | { error: string }> {
  const handleOrDid = normalizeHandleOrDid(opts.handleOrDid);
  if (!handleOrDid) {
    return { error: "Enter a valid Atmosphere or Bluesky handle." };
  }

  try {
    const origin = new URL(opts.redirectUri).origin.replace(
      "http://localhost",
      "http://127.0.0.1",
    );
    const client = await getOAuthClient(origin);
    const authorizeUrl = await client.authorize(handleOrDid, {
      scope: ATPROTO_SCOPE,
      state: opts.state,
    });
    return { authorizeUrl: authorizeUrl.toString() };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not start ATProto OAuth for that handle.",
    };
  }
}

/**
 * Start OAuth at the Bluesky PDS with no handle, so the host can offer
 * registration. prompt=create is sent only when that host advertises it.
 */
export async function beginAtprotoCreateAccountOAuth(opts: {
  redirectUri: string;
  state: string;
}): Promise<{ authorizeUrl: string } | { error: string }> {
  try {
    const origin = new URL(opts.redirectUri).origin.replace(
      "http://localhost",
      "http://127.0.0.1",
    );
    const client = await getOAuthClient(origin);
    const createPrompt = await pdsAdvertisesCreatePrompt(BSKY_PDS_URL);
    const authorizeUrl = await client.authorize(BSKY_PDS_URL, {
      scope: ATPROTO_SCOPE,
      state: opts.state,
      ...(createPrompt ? { prompt: "create" as const } : {}),
    });
    return { authorizeUrl: authorizeUrl.toString() };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not start ATProto account creation.",
    };
  }
}

export async function completeAtprotoOAuth(opts: {
  params: URLSearchParams;
  origin: string;
}): Promise<AtprotoSession | { error: string }> {
  try {
    const client = await getOAuthClient(opts.origin);
    const { session } = await client.callback(opts.params);
    const handle =
      (await resolveHandleForDid(session.did)) ??
      normalizeHandleOrDid(opts.params.get("login_hint") ?? "") ??
      session.did;
    const saved = await readSavedSession();
    if (saved) {
      await writeSavedSession({ ...saved, did: session.did, handle });
    }
    return { did: session.did, handle };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "ATProto OAuth callback failed.",
    };
  }
}

export async function getSignedInProfile(): Promise<SignedInProfile | null> {
  const saved = await readSavedSession();
  if (!saved?.did || !saved.handle) return null;
  return { did: saved.did, handle: saved.handle };
}

export async function signOutAtproto(): Promise<void> {
  const saved = await readSavedSession();
  if (saved?.did) {
    try {
      const origin = process.env.NEXT_PUBLIC_APP_URL
        ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin
        : "http://127.0.0.1:3000";
      const client = await getOAuthClient(origin);
      await client.revoke(saved.did);
    } catch {
      // Cookie clearing still signs the browser out.
    }
  }
  await clearOAuthCookies();
}

/**
 * Group OAuth stays unwired. Personal login does not use the group console.
 * Host URL: NEXT_PUBLIC_GROUP_HOST_URL, else NEXT_PUBLIC_GROUP_HOST_URL_DEV.
 */
export async function beginGroupOAuth(_opts: {
  groupHostUrl: string;
  memberDid: string;
}): Promise<{ authorizeUrl: string } | { error: string }> {
  void _opts;
  const host = getGroupHostUrl();
  return {
    error: host
      ? "Group OAuth against group-host is not wired yet."
      : "Group OAuth against group-host is not wired yet. Deploy group-host and set NEXT_PUBLIC_GROUP_HOST_URL_DEV or NEXT_PUBLIC_GROUP_HOST_URL.",
  };
}
