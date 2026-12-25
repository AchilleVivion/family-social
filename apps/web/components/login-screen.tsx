"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";

function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  if (code === "access_denied") return "Sign-in was cancelled.";
  if (code === "missing_code") return "Sign-in did not return an authorization code.";
  return "Sign-in failed. Try again with your Atmosphere handle.";
}

export function LoginScreen({
  error,
}: Readonly<{
  error?: string | null;
}>) {
  const searchParams = useSearchParams();
  const [handle, setHandle] = useState("");
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(error ?? null);
  const visibleError = formError ?? authErrorMessage(searchParams.get("auth_error"));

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
        throw new Error(data.error || "Could not start sign-in.");
      }
      window.location.assign(data.authorizeUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not start sign-in.");
      setPending(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-card">
        <p className="brand-kicker">Private family circle</p>
        <h1>FamilySocial</h1>
        <p>
          Sign in with your Atmosphere or Bluesky handle. Your account stays on
          your public PDS; this app does not keep family posts on our server.
        </p>
        <form onSubmit={onSubmit}>
          <label htmlFor="oauth-handle">Handle</label>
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
            {pending ? "Continuing…" : "Sign in with Atmosphere"}
          </button>
        </form>
        <p className="muted login-hint">
          Local sign-in uses <code>http://127.0.0.1:3000</code>, not localhost.
        </p>
      </section>
    </main>
  );
}
