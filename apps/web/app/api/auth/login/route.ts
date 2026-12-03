import { NextResponse } from "next/server";
import { beginAtprotoOAuth } from "@/lib/atproto/oauth";

/**
 * POST /api/auth/login — stub entry for ATProto OAuth.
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

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const result = await beginAtprotoOAuth({
    handleOrDid: handle,
    redirectUri: `${appUrl}/api/auth/callback`,
    state: crypto.randomUUID(),
  });

  if ("error" in result) {
    return NextResponse.json(
      {
        ok: false,
        todo: true,
        error: result.error,
      },
      { status: 501 },
    );
  }

  return NextResponse.json({ ok: true, authorizeUrl: result.authorizeUrl });
}
