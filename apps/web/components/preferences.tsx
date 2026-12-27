"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CONSENT_COOKIE,
  COOKIE_MAX_AGE_SECONDS,
  LEGACY_LANGUAGE_KEY,
  LEGACY_THEME_KEY,
  SETTINGS_COOKIE,
  cookieAssignment,
  serializeSettingsCookie,
  snapshotFromCookieHeader,
  type CookieConsent,
} from "@/lib/browser-settings";
import {
  isLanguageChoice,
  isThemeId,
  resolveLocale,
  translate,
  type LanguageChoice,
  type Locale,
  type MessageKey,
  type ThemeId,
} from "@/lib/i18n";

type Preferences = {
  locale: Locale;
  language: LanguageChoice;
  theme: ThemeId;
  consent: CookieConsent | null;
  setLanguage: (next: LanguageChoice) => void;
  setTheme: (next: ThemeId) => void;
  allowCookies: () => void;
  declineCookies: () => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

type SettingsStore = {
  language: LanguageChoice;
  theme: ThemeId;
  consent: CookieConsent | null;
  hydrated: boolean;
};

const PreferencesContext = createContext<Preferences | null>(null);
const listeners = new Set<() => void>();

const serverStore: SettingsStore = {
  language: "device",
  theme: "default",
  consent: null,
  hydrated: false,
};

let store: SettingsStore = { ...serverStore };

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function cookieSecure(): boolean {
  return window.location.protocol === "https:";
}

function writeCookie(name: string, value: string, maxAge: number) {
  document.cookie = cookieAssignment(name, value, {
    maxAge,
    secure: cookieSecure(),
  });
}

function persistConsent(consent: CookieConsent) {
  writeCookie(CONSENT_COOKIE, consent, COOKIE_MAX_AGE_SECONDS);
}

function persistSettings() {
  writeCookie(
    SETTINGS_COOKIE,
    serializeSettingsCookie({ language: store.language, theme: store.theme }),
    COOKIE_MAX_AGE_SECONDS,
  );
}

function clearSettingsCookie() {
  writeCookie(SETTINGS_COOKIE, "", 0);
}

function clearLegacyStorage() {
  try {
    window.localStorage.removeItem(LEGACY_LANGUAGE_KEY);
    window.localStorage.removeItem(LEGACY_THEME_KEY);
  } catch {
    // Private mode can block storage; settings still apply in memory.
  }
}

function hydrateStore() {
  if (store.hydrated || typeof document === "undefined") return;
  const snapshot = snapshotFromCookieHeader(document.cookie);
  store = {
    language: snapshot.settings?.language ?? "device",
    theme: snapshot.settings?.theme ?? "default",
    consent: snapshot.consent,
    hydrated: true,
  };
  clearLegacyStorage();
}

function getSnapshot(): SettingsStore {
  hydrateStore();
  return store;
}

function getServerSnapshot(): SettingsStore {
  return serverStore;
}

function deviceLanguage(): string {
  return navigator.language || navigator.languages?.[0] || "en";
}

function getServerDeviceLanguage(): string {
  return "en";
}

function applyLanguage(next: LanguageChoice) {
  if (!isLanguageChoice(next)) return;
  hydrateStore();
  store = { ...store, language: next };
  if (store.consent === "accepted") persistSettings();
  emit();
}

function applyTheme(next: ThemeId) {
  if (!isThemeId(next)) return;
  hydrateStore();
  store = { ...store, theme: next };
  if (store.consent === "accepted") persistSettings();
  emit();
}

function applyConsent(next: CookieConsent) {
  hydrateStore();
  store = { ...store, consent: next };
  persistConsent(next);
  if (next === "accepted") persistSettings();
  else clearSettingsCookie();
  emit();
}

function CookieConsentBanner() {
  const { t, consent, allowCookies, declineCookies } = usePreferences();
  const [pending, setPending] = useState<"allow" | "decline" | null>(null);

  if (consent) return null;

  async function choose(kind: "allow" | "decline") {
    setPending(kind);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    if (kind === "allow") allowCookies();
    else declineCookies();
    setPending(null);
  }

  return (
    <aside className="cookie-banner" role="dialog" aria-labelledby="cookie-consent-title" data-testid="cookie-consent">
      <div>
        <h2 id="cookie-consent-title">{t("cookieConsentTitle")}</h2>
        <p>{t("cookieConsentHelp")}</p>
      </div>
      <div className="cookie-banner-actions">
        <button
          type="button"
          className="cookie-allow"
          disabled={pending !== null}
          onClick={() => void choose("allow")}
        >
          {pending === "allow" ? t("cookieAllowing") : t("cookieAllow")}
        </button>
        <button
          type="button"
          className="cookie-decline"
          disabled={pending !== null}
          onClick={() => void choose("decline")}
        >
          {pending === "decline" ? t("cookieDeclining") : t("cookieDecline")}
        </button>
      </div>
    </aside>
  );
}

export function PreferencesProvider({ children }: Readonly<{ children: ReactNode }>) {
  const settings = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const device = useSyncExternalStore(subscribe, deviceLanguage, getServerDeviceLanguage);
  const locale = resolveLocale(settings.language, device);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = settings.theme;
  }, [locale, settings.theme]);

  const value = useMemo<Preferences>(
    () => ({
      locale,
      language: settings.language,
      theme: settings.theme,
      consent: settings.hydrated ? settings.consent : null,
      setLanguage: applyLanguage,
      setTheme: applyTheme,
      allowCookies() {
        applyConsent("accepted");
      },
      declineCookies() {
        applyConsent("declined");
      },
      t(key, vars) {
        return translate(locale, key, vars);
      },
    }),
    [locale, settings.consent, settings.hydrated, settings.language, settings.theme],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
      <CookieConsentBanner />
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): Preferences {
  const value = useContext(PreferencesContext);
  if (!value) {
    throw new Error("PreferencesProvider is missing.");
  }
  return value;
}
