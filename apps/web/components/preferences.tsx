"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  LANGUAGE_KEY,
  THEME_KEY,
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
  setLanguage: (next: LanguageChoice) => void;
  setTheme: (next: ThemeId) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const PreferencesContext = createContext<Preferences | null>(null);
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readStoredLanguage(): LanguageChoice {
  const stored = window.localStorage.getItem(LANGUAGE_KEY);
  return isLanguageChoice(stored) ? stored : "device";
}

function readStoredTheme(): ThemeId {
  const stored = window.localStorage.getItem(THEME_KEY);
  return isThemeId(stored) ? stored : "default";
}

function deviceLanguage(): string {
  return navigator.language || navigator.languages?.[0] || "en";
}

function getServerLanguage(): LanguageChoice {
  return "device";
}

function getServerTheme(): ThemeId {
  return "default";
}

function getServerDeviceLanguage(): string {
  return "en";
}

export function PreferencesProvider({ children }: Readonly<{ children: ReactNode }>) {
  const language = useSyncExternalStore(subscribe, readStoredLanguage, getServerLanguage);
  const theme = useSyncExternalStore(subscribe, readStoredTheme, getServerTheme);
  const device = useSyncExternalStore(subscribe, deviceLanguage, getServerDeviceLanguage);
  const locale = resolveLocale(language, device);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = theme;
  }, [locale, theme]);

  const value = useMemo<Preferences>(
    () => ({
      locale,
      language,
      theme,
      setLanguage(next) {
        window.localStorage.setItem(LANGUAGE_KEY, next);
        emit();
      },
      setTheme(next) {
        window.localStorage.setItem(THEME_KEY, next);
        emit();
      },
      t(key, vars) {
        return translate(locale, key, vars);
      },
    }),
    [language, locale, theme],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const value = useContext(PreferencesContext);
  if (!value) {
    throw new Error("PreferencesProvider is missing.");
  }
  return value;
}
