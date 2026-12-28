"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { PhoneInstallSettings } from "@/components/phone-settings";
import { usePreferences } from "@/components/preferences";
import { completeHandleInput } from "@/lib/atproto/handle";

type PendingAction = "sign-in" | "create-account" | null;

export function LoginScreen({
  error,
}: Readonly<{
  error?: string | null;
}>) {
  const { t } = usePreferences();
  const searchParams = useSearchParams();
  const [handle, setHandle] = useState("");
  const [pending, setPending] = useState<PendingAction>(null);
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
  const busy = pending !== null;

  async function startOAuth(
    action: Exclude<PendingAction, null>,
    body: { handle: string } | { createAccount: true },
    fallbackError: string,
  ) {
    setPending(action);
    setFormError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as {
        authorizeUrl?: string;
        error?: string;
      };
      if (!response.ok || !data.authorizeUrl) {
        throw new Error(data.error || fallbackError);
      }
      window.location.assign(data.authorizeUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : fallbackError);
      setPending(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await startOAuth(
      "sign-in",
      { handle: completeHandleInput(handle) },
      t("couldNotStartSignIn"),
    );
  }

  async function onCreateAccount() {
    await startOAuth(
      "create-account",
      { createAccount: true },
      t("couldNotStartCreateAccount"),
    );
  }

  return (
    <main className="login-screen">
      <section className="login-card">
        <h1>FamilySocial</h1>
        <p>{t("signInHelp")}</p>
        <form onSubmit={onSubmit}>
          <label htmlFor="oauth-handle">{t("handleField")}</label>
          <input
            id="oauth-handle"
            name="handle"
            autoComplete="username"
            placeholder="you"
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            disabled={busy}
          />
          {visibleError ? (
            <p className="login-error" role="alert">
              {visibleError}
            </p>
          ) : null}
          <button type="submit" disabled={busy || !handle.trim()}>
            {pending === "sign-in" ? t("continuing") : t("signIn")}
          </button>
        </form>
        <div className="login-create">
          <p>{t("createAccountHelp")}</p>
          <button
            type="button"
            className="login-create-button"
            onClick={() => void onCreateAccount()}
            disabled={busy}
          >
            {pending === "create-account" ? t("creatingAccount") : t("createAccount")}
          </button>
        </div>
        {busy ? (
          <p className="muted login-pending" role="status">
            {pending === "create-account" ? t("creatingAccount") : t("startingSignIn")}
          </p>
        ) : null}
        <PhoneInstallSettings />
      </section>
    </main>
  );
}
