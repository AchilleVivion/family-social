/**
 * ATProto OAuth stub for FamilySocial.
 *
 * MVP plan: personal-account OAuth → group-host checks roles for the family group.
 * Do not treat this module as a working client yet.
 *
 * References:
 * - https://atproto.com/specs/oauth
 * - https://www.atmospheregroups.org/build/
 * - Group host OAuth: https://github.com/bluesky-social/group-host
 */

export type AtprotoSession = {
  did: string;
  handle: string;
  /** Access token for the member PDS — placeholder only */
  accessToken?: string;
};

/**
 * TODO: Start ATProto OAuth (PAR / authorize) against the user’s PDS.
 * Return a redirect URL once client metadata and redirect URIs are registered.
 */
export async function beginAtprotoOAuth(_opts: {
  handleOrDid: string;
  redirectUri: string;
  state: string;
}): Promise<{ authorizeUrl: string } | { error: string }> {
  void _opts;
  return {
    error:
      "ATProto OAuth is not wired yet. Configure client metadata and redirect URIs, then implement PAR + token exchange.",
  };
}

/**
 * TODO: Handle OAuth callback — exchange code, store session (encrypted cookie / server store).
 */
export async function completeAtprotoOAuth(_opts: {
  code: string;
  state: string;
}): Promise<AtprotoSession | { error: string }> {
  void _opts;
  return {
    error: "ATProto OAuth callback is not implemented yet.",
  };
}

/**
 * TODO: After personal sign-in, request group-scoped permissions at NEXT_PUBLIC_GROUP_HOST_URL.
 */
export async function beginGroupOAuth(_opts: {
  groupHostUrl: string;
  memberDid: string;
}): Promise<{ authorizeUrl: string } | { error: string }> {
  void _opts;
  return {
    error:
      "Group OAuth against group-host is not wired yet. Deploy group-host and set NEXT_PUBLIC_GROUP_HOST_URL.",
  };
}
