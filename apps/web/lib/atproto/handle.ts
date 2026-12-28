const HANDLE_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DID_PATTERN = /^did:(plc|web):[a-zA-Z0-9._:%-]+$/;
const BSKY_SOCIAL_SUFFIX = ".bsky.social";

export function normalizeHandleOrDid(input: string): string | null {
  const value = input.trim().replace(/^@/, "");
  if (!value) return null;
  if (value.startsWith("did:")) {
    return DID_PATTERN.test(value) ? value : null;
  }
  const handle = value.toLowerCase();
  return HANDLE_PATTERN.test(handle) ? handle : null;
}

export function initialsFromHandle(handle: string): string {
  const base = handle.replace(/^@/, "").split(".")[0] ?? handle;
  const letters = base.replace(/[^a-zA-Z0-9]/g, "");
  return (letters.slice(0, 2) || "FS").toUpperCase();
}

/** Append `.bsky.social` when the typed value has no dot. Leave full handles, DIDs, and other domains as typed. */
export function completeHandleInput(input: string): string {
  const trimmed = input.trim();
  const withoutAt = trimmed.replace(/^@+/, "");
  if (!withoutAt) return "";
  if (withoutAt.toLowerCase().startsWith("did:")) return withoutAt;
  if (!withoutAt.includes(".")) return `${withoutAt}${BSKY_SOCIAL_SUFFIX}`;
  return withoutAt;
}

/** Hide a trailing `.bsky.social` for display. Other domains and DIDs stay fully visible. */
export function displayHandle(value: string): string {
  if (!value) return value;
  const leadingAt = value.startsWith("@");
  const body = leadingAt ? value.slice(1) : value;
  if (
    body.length > BSKY_SOCIAL_SUFFIX.length &&
    body.toLowerCase().endsWith(BSKY_SOCIAL_SUFFIX)
  ) {
    const shortened = body.slice(0, -BSKY_SOCIAL_SUFFIX.length);
    return leadingAt ? `@${shortened}` : shortened;
  }
  return value;
}

/** Keep a stored conversation name when the editor still shows the shortened handle. */
export function storedConversationName(edited: string, stored: string): string {
  const next = edited.trim();
  return next === displayHandle(stored) ? stored : next;
}

/** Shorten every `.bsky.social` handle inside a displayed sentence. Other domains stay visible. */
export function displayHandlesInText(text: string): string {
  return text.replace(
    /(^|[^a-zA-Z0-9-])(@?)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)\.bsky\.social\b/gi,
    "$1$2$3",
  );
}
