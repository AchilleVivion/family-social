import {
  isLanguageChoice,
  isThemeId,
  type LanguageChoice,
  type ThemeId,
} from "./i18n";

export const CONSENT_COOKIE = "familysocial.consent";
export const SETTINGS_COOKIE = "familysocial.settings";
export const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
export const LEGACY_LANGUAGE_KEY = "familysocial.language";
export const LEGACY_THEME_KEY = "familysocial.theme";

export type CookieConsent = "accepted" | "declined";

export type StoredSettings = {
  language: LanguageChoice;
  theme: ThemeId;
};

export function readNamedCookie(header: string, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) !== name) continue;
    const raw = trimmed.slice(eq + 1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export function isCookieConsent(value: string | null | undefined): value is CookieConsent {
  return value === "accepted" || value === "declined";
}

export function parseSettingsCookie(value: string | null): StoredSettings | null {
  if (!value) return null;
  const [language, theme] = value.split("|");
  if (!isLanguageChoice(language) || !isThemeId(theme)) return null;
  return { language, theme };
}

export function serializeSettingsCookie(settings: StoredSettings): string {
  return `${settings.language}|${settings.theme}`;
}

export function cookieAssignment(
  name: string,
  value: string,
  options: { maxAge: number; secure: boolean },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${options.maxAge}`,
    "SameSite=Lax",
  ];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export function snapshotFromCookieHeader(header: string): {
  consent: CookieConsent | null;
  settings: StoredSettings | null;
} {
  const consentValue = readNamedCookie(header, CONSENT_COOKIE);
  const consent = isCookieConsent(consentValue) ? consentValue : null;
  const settings =
    consent === "accepted"
      ? parseSettingsCookie(readNamedCookie(header, SETTINGS_COOKIE))
      : null;
  return { consent, settings };
}
