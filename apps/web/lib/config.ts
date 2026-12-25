/**
 * Public URLs for the Next.js app and the Atmosphere Groups host.
 * Login itself is the member PDS / Bluesky OAuth flow, not the group console.
 */

/**
 * Bluesky currently advertises only transitional OAuth scopes.
 * `transition:generic` is required for PDS resource access, service auth, and Spaces.
 * `transition:chat.bsky` unlocks Bluesky DMs when the PDS allows them.
 */
export const ATPROTO_SCOPE = "atproto transition:generic transition:chat.bsky";
export const OAUTH_CALLBACK_PATH = "/api/auth/callback";
export const CLIENT_METADATA_PATH = "/oauth-client-metadata.json";
export const JWKS_PATH = "/.well-known/jwks.json";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLoopbackHost(host: string): boolean {
  const hostname = host.split(":")[0]?.toLowerCase() ?? "";
  return LOOPBACK_HOSTS.has(hostname);
}

export function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

/**
 * Prefer the custom group-host domain when set; otherwise the Fly default.
 */
export function getGroupHostUrl(): string | null {
  const custom = process.env.NEXT_PUBLIC_GROUP_HOST_URL?.trim();
  if (custom) return stripTrailingSlash(custom);
  const staging = process.env.NEXT_PUBLIC_GROUP_HOST_URL_DEV?.trim();
  if (staging) return stripTrailingSlash(staging);
  return null;
}

export function groupHostServiceDid(hostUrl: string): string {
  return `did:web:${new URL(hostUrl).host}#atgrp`;
}

export function groupHostDid(hostUrl: string): string {
  return `did:web:${new URL(hostUrl).host}`;
}

export function originFromRequest(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host") || url.host;
  if (isLoopbackHost(host)) {
    const port = host.includes(":") ? host.split(":")[1] : url.port || "3000";
    return `http://127.0.0.1:${port || "3000"}`;
  }
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || url.protocol.replace(":", "") || "https";
  return `${proto}://${host}`;
}

export function redirectUriForOrigin(origin: string): string {
  return `${stripTrailingSlash(origin)}${OAUTH_CALLBACK_PATH}`;
}

export function clientMetadataUrl(origin: string): string {
  return `${stripTrailingSlash(origin)}${CLIENT_METADATA_PATH}`;
}

export function jwksUrl(origin: string): string {
  return `${stripTrailingSlash(origin)}${JWKS_PATH}`;
}
