import { NextResponse } from "next/server";
import { originFromRequest, redirectUriForOrigin } from "@/lib/config";
import {
  beginAtprotoCreateAccountOAuth,
  beginAtprotoOAuth,
} from "@/lib/atproto/oauth";

/**
 * POST /api/auth/login — start ATProto OAuth against the member PDS / Bluesky.
 * Body: { handle: string } for an existing account, or { createAccount: true }
 * to start registration on the Bluesky PDS. FamilySocial never accepts a password.
 */
export async function POST(request: Request) {
  let handle = "";
  let createAccount = false;
  try {
    const body = (await request.json()) as {
      handle?: string;
      createAccount?: boolean;
    };
    handle = body.handle?.trim() ?? "";
    createAccount = body.createAccount === true;
  } catch {
    return NextResponse.json({ error: "Expected JSON body with handle" }, { status: 400 });
  }

  const origin = originFromRequest(request);
  const redirectUri = redirectUriForOrigin(origin);
  const state = crypto.randomUUID();

  if (createAccount) {
    const result = await beginAtprotoCreateAccountOAuth({ redirectUri, state });
    if ("error" in result) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, authorizeUrl: result.authorizeUrl });
  }

  if (!handle) {
    return NextResponse.json({ error: "handle is required" }, { status: 400 });
  }

  const result = await beginAtprotoOAuth({
    handleOrDid: handle,
    redirectUri,
    state,
  });

  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, authorizeUrl: result.authorizeUrl });
}
