import { NextResponse } from "next/server";
import { originFromRequest, redirectUriForOrigin } from "@/lib/config";
import { beginAtprotoOAuth } from "@/lib/atproto/oauth";

/**
 * POST /api/auth/login — start ATProto OAuth against the member PDS / Bluesky.
 * Body: { handle: string }
 */
export async function POST(request: Request) {
  let handle = "";
  try {
    const body = (await request.json()) as { handle?: string };
    handle = body.handle?.trim() ?? "";
  } catch {
    return NextResponse.json({ error: "Expected JSON body with handle" }, { status: 400 });
  }

  if (!handle) {
    return NextResponse.json({ error: "handle is required" }, { status: 400 });
  }

  const origin = originFromRequest(request);
  const result = await beginAtprotoOAuth({
    handleOrDid: handle,
    redirectUri: redirectUriForOrigin(origin),
    state: crypto.randomUUID(),
  });

  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, authorizeUrl: result.authorizeUrl });
}
