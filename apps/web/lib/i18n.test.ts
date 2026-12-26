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
  });

  it("accepts stored language and theme choices", () => {
    expect(isLanguageChoice("fr")).toBe(true);
    expect(isLanguageChoice("de")).toBe(false);
    expect(isThemeId("ocean")).toBe(true);
    expect(isThemeId("pink")).toBe(false);
  });
});
