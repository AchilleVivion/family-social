import { NextResponse } from "next/server";
import { originFromRequest } from "@/lib/config";
import { completeAtprotoOAuth } from "@/lib/atproto/oauth";

/**
 * GET /api/auth/callback — ATProto OAuth redirect target.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = originFromRequest(request);
  const home = new URL("/", origin);
  const error = url.searchParams.get("error");

  if (error) {
    home.searchParams.set("auth_error", error);
    return NextResponse.redirect(home);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    home.searchParams.set("auth_error", "missing_code");
    return NextResponse.redirect(home);
  }

  const session = await completeAtprotoOAuth({
    params: url.searchParams,
    origin,
  });
  if ("error" in session) {
    home.searchParams.set("auth_error", "login_failed");
    return NextResponse.redirect(home);
  }

  return NextResponse.redirect(home);
}
