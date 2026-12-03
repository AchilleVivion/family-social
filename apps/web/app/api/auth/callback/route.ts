import { NextResponse } from "next/server";
import { completeAtprotoOAuth } from "@/lib/atproto/oauth";

/**
 * GET /api/auth/callback — ATProto OAuth redirect target (stub).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  if (!code || !state) {
    return NextResponse.json(
      { ok: false, error: "Missing code or state", todo: true },
      { status: 400 },
    );
  }

  const session = await completeAtprotoOAuth({ code, state });
  if ("error" in session) {
    return NextResponse.json(
      { ok: false, todo: true, error: session.error },
      { status: 501 },
    );
  }

  // TODO: set session cookie and redirect to /
  return NextResponse.json({ ok: true, did: session.did, handle: session.handle });
}
