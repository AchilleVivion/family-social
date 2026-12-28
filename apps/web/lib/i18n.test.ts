import { describe, expect, it } from "vitest";
import { isLanguageChoice, isThemeId, resolveLocale, translate } from "./i18n";

describe("i18n", () => {
  it("follows the device language and falls back to English", () => {
    expect(resolveLocale("device", "fr-FR")).toBe("fr");
    expect(resolveLocale("device", "de-DE")).toBe("en");
    expect(resolveLocale("en", "fr-FR")).toBe("en");
    expect(resolveLocale(null, undefined)).toBe("en");
  });

  it("translates and interpolates French copy", () => {
    expect(translate("fr", "messages")).toBe("Messages");
    expect(translate("en", "membersCount", { count: 2 })).toBe("2 members");
    expect(translate("fr", "inviteTo", { name: "Cousins" })).toMatch(/Cousins/);
    expect(translate("fr", "cookieAllow")).toBe("Autoriser les cookies");
    expect(translate("en", "photoStillTooLarge", { limit: "1 MB" })).toMatch(/1 MB/);
    expect(translate("fr", "preparingPhoto")).toMatch(/photo/i);
    expect(translate("en", "iosNotificationsNeedHomeScreen")).toMatch(/iOS 16.4/);
    expect(translate("fr", "installApp")).toMatch(/FamilySocial/);
    expect(translate("en", "missing-copy" as never)).toBe("missing-copy");
  });

  it("drops the circled helper copy from the translation table", async () => {
    const { dictionaries } = await import("./i18n");
    const english = Object.values(dictionaries.en).join("\n");
    const french = Object.values(dictionaries.fr).join("\n");
    expect(english).not.toMatch(/Private family circle|combined view|127\.0\.0\.1:3000|Home shows every Moments group/);
    expect(french).not.toMatch(/Cercle familial privé|vue combinée|127\.0\.0\.1:3000|Accueil affiche chaque groupe Moments/);
  });

  it("accepts stored language and theme choices", () => {
    expect(isLanguageChoice("fr")).toBe(true);
    expect(isLanguageChoice("de")).toBe(false);
    expect(isThemeId("ocean")).toBe(true);
    expect(isThemeId("pink")).toBe(false);
  });
});
