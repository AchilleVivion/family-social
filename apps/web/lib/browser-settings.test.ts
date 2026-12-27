import { describe, expect, it } from "vitest";
import {
  CONSENT_COOKIE,
  SETTINGS_COOKIE,
  cookieAssignment,
  parseSettingsCookie,
  readNamedCookie,
  serializeSettingsCookie,
  snapshotFromCookieHeader,
} from "./browser-settings";

describe("browser settings cookies", () => {
  it("reads a named cookie from a header", () => {
    expect(readNamedCookie("a=1; familysocial.consent=accepted; b=2", CONSENT_COOKIE)).toBe(
      "accepted",
    );
    expect(readNamedCookie("", CONSENT_COOKIE)).toBeNull();
    expect(readNamedCookie("other=1", CONSENT_COOKIE)).toBeNull();
    expect(readNamedCookie("familysocial.consent=%E0%A4%A", CONSENT_COOKIE)).toBe("%E0%A4%A");
    expect(readNamedCookie("novalue; familysocial.consent=declined", CONSENT_COOKIE)).toBe("declined");
  });

  it("parses and serializes language and theme", () => {
    expect(serializeSettingsCookie({ language: "fr", theme: "ocean" })).toBe("fr|ocean");
    expect(parseSettingsCookie("fr|ocean")).toEqual({ language: "fr", theme: "ocean" });
    expect(parseSettingsCookie("de|ocean")).toBeNull();
    expect(parseSettingsCookie("fr|pink")).toBeNull();
    expect(parseSettingsCookie(null)).toBeNull();
  });

  it("loads settings only after cookies are accepted", () => {
    const accepted = `${CONSENT_COOKIE}=accepted; ${SETTINGS_COOKIE}=${encodeURIComponent("fr|night")}`;
    expect(snapshotFromCookieHeader(accepted)).toEqual({
      consent: "accepted",
      settings: { language: "fr", theme: "night" },
    });
    expect(
      snapshotFromCookieHeader(
        `${CONSENT_COOKIE}=declined; ${SETTINGS_COOKIE}=${encodeURIComponent("fr|night")}`,
      ),
    ).toEqual({ consent: "declined", settings: null });
    expect(snapshotFromCookieHeader(`${SETTINGS_COOKIE}=fr|night`)).toEqual({
      consent: null,
      settings: null,
    });
  });

  it("builds a first-party cookie assignment", () => {
    expect(cookieAssignment(CONSENT_COOKIE, "accepted", { maxAge: 10, secure: true })).toBe(
      "familysocial.consent=accepted; Path=/; Max-Age=10; SameSite=Lax; Secure",
    );
  });
});
