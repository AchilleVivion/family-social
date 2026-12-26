const DEV_AUTH_SECRET = "family-social-dev-auth-secret-do-not-use-in-prod";

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is required in production");
  }
  return DEV_AUTH_SECRET;
}

export function getPrivateKeyJwk(): string | null {
  const value = process.env.ATPROTO_PRIVATE_KEY?.trim() || process.env.PRIVATE_KEY?.trim();
  return value || null;
}

export function shouldDisableSsrfProtection(): boolean {
  return process.env.ATPROTO_DISABLE_SSRF === "1" || process.env.NODE_ENV !== "production";
}
