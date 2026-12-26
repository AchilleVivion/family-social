import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getAuthSecret } from "./secret";

export const STATE_COOKIE = "fs_oauth_state";
export const SESSION_COOKIE = "fs_oauth_session";

const CHUNK_SIZE = 3500;
const MAX_CHUNKS = 8;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export type CookieOptions = {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: string;
  maxAge: number;
};

export type CookieJar = {
  get(name: string): string | undefined;
  set(name: string, value: string, options: CookieOptions): void;
  delete(name: string): void;
};

export function cookieOptions(maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

function keyFromSecret(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

export function encryptJson(value: unknown, secret = getAuthSecret()): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", keyFromSecret(secret), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function decryptJson<T>(payload: string, secret = getAuthSecret()): T | null {
  try {
    const buffer = Buffer.from(payload, "base64url");
    const iv = buffer.subarray(0, IV_LENGTH);
    const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    if (tag.length !== AUTH_TAG_LENGTH) return null;
    const encrypted = buffer.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    const decipher = createDecipheriv("aes-256-gcm", keyFromSecret(secret), iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
      "utf8",
    );
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function chunkName(base: string, index: number): string {
  return `${base}.${index}`;
}

export function readChunkedCookie(jar: CookieJar, base: string): string | null {
  const first = jar.get(chunkName(base, 0)) ?? jar.get(base);
  if (!first) return null;
  if (!jar.get(chunkName(base, 0))) return first;
  const parts = [first];
  for (let index = 1; index < MAX_CHUNKS; index += 1) {
    const part = jar.get(chunkName(base, index));
    if (!part) break;
    parts.push(part);
  }
  return parts.join("");
}

export function writeChunkedCookie(
  jar: CookieJar,
  base: string,
  value: string,
  maxAge: number,
): void {
  const options = cookieOptions(maxAge);
  const chunks = [];
  for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
    chunks.push(value.slice(offset, offset + CHUNK_SIZE));
  }
  if (chunks.length === 0 || chunks.length > MAX_CHUNKS) {
    throw new Error("OAuth cookie payload is too large");
  }
  chunks.forEach((chunk, index) => {
    jar.set(chunkName(base, index), chunk, options);
  });
  for (let index = chunks.length; index < MAX_CHUNKS; index += 1) {
    jar.delete(chunkName(base, index));
  }
  jar.delete(base);
}

export function clearChunkedCookie(jar: CookieJar, base: string): void {
  jar.delete(base);
  for (let index = 0; index < MAX_CHUNKS; index += 1) {
    jar.delete(chunkName(base, index));
  }
}

export async function nextCookieJar(): Promise<CookieJar> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  return {
    get(name) {
      return store.get(name)?.value;
    },
    set(name, value, options) {
      store.set(name, value, options);
    },
    delete(name) {
      store.delete(name);
    },
  };
}
