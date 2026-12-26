"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { usePreferences } from "@/components/preferences";

export function LoginScreen({
  error,
}: Readonly<{
  error?: string | null;
}>) {
  const { t } = usePreferences();
  const searchParams = useSearchParams();
  const [handle, setHandle] = useState("");
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(error ?? null);
  const code = searchParams.get("auth_error");
  const authError =
    code === "access_denied"
      ? t("signInCancelled")
      : code === "missing_code"
        ? t("signInMissingCode")
        : code
          ? t("signInFailed")
          : null;
  const visibleError = formError ?? authError;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setFormError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle }),
      });
      const data = (await response.json()) as {
        authorizeUrl?: string;
        error?: string;
      };
      if (!response.ok || !data.authorizeUrl) {
        throw new Error(data.error || t("couldNotStartSignIn"));
      }
      window.location.assign(data.authorizeUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t("couldNotStartSignIn"));
      setPending(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-card">
        <p className="brand-kicker">{t("privateCircle")}</p>
        <h1>FamilySocial</h1>
        <p>{t("signInHelp")}</p>
        <form onSubmit={onSubmit}>
          <label htmlFor="oauth-handle">{t("handleField")}</label>
          <input
            id="oauth-handle"
            name="handle"
            autoComplete="username"
            placeholder="you.bsky.social"
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            disabled={pending}
          />
          {visibleError ? (
            <p className="login-error" role="alert">
              {visibleError}
            </p>
          ) : null}
          <button type="submit" disabled={pending || !handle.trim()}>
            {pending ? t("continuing") : t("signIn")}
          </button>
        </form>
        <p className="muted login-hint">{t("localSignIn")}</p>
      </section>
    </main>
  );
}
