/**
 * Public URLs for the Next.js app and the Atmosphere Groups host.
 * Login itself is the member PDS / Bluesky OAuth flow, not the group console.
 */

/**
 * PDS resource access and group-host service auth still need `transition:generic`.
 * Space writes are separate: the member PDS requires explicit `space:` grants.
 * `authority=*` covers group Spaces the member belongs to. Inbox create needs
 * `manage=create`. Collections are listed because those space types may not
 * publish a default collection set. Group messages stay on group Space records;
 * contact chats use one-to-one Spaces that either contact may own.
 */
export const MOMENTS_SPACE_SCOPE =
  "space:social.grain.group.pool?authority=*&skey=self&collection=social.grain.photo&collection=app.bsky.feed.post&collection=social.grain.comment&collection=social.familysocial.moment.reaction";
export const MESSENGER_SPACE_SCOPE =
  "space:social.kinspaces.community?authority=*&skey=chat&collection=social.kinspaces.chat.message&collection=social.grain.chat.message";
export const INBOX_SPACE_SCOPE =
  "space:org.atgrp.inbox?authority=self&skey=self&manage=create";

export const CONTACT_SPACE_SCOPE =
  "space:social.familysocial.contact.chat?authority=*&collection=social.familysocial.contact.message&collection=social.familysocial.contact.member&manage=create&manage=update&manage=delete";
export const CONTACT_INBOX_SPACE_SCOPE =
  "space:social.familysocial.contact.inbox?authority=*&skey=self&collection=social.familysocial.contact.request&collection=social.familysocial.contact.declined&manage=create&manage=update";

export const ATPROTO_SCOPE = [
  "atproto",
  "transition:generic",
  MOMENTS_SPACE_SCOPE,
  MESSENGER_SPACE_SCOPE,
  INBOX_SPACE_SCOPE,
  CONTACT_SPACE_SCOPE,
  CONTACT_INBOX_SPACE_SCOPE,
].join(" ");

const REQUIRED_SCOPE_MARKERS = [
  "transition:generic",
  "space:social.grain.group.pool",
  "social.grain.comment",
  "social.familysocial.moment.reaction",
  "space:social.kinspaces.community",
  "space:org.atgrp.inbox",
  "space:social.familysocial.contact.chat",
  "space:social.familysocial.contact.inbox",
] as const;

export function sessionHasRequiredScopes(scope: string): boolean {
  return REQUIRED_SCOPE_MARKERS.every((marker) => scope.includes(marker));
}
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
