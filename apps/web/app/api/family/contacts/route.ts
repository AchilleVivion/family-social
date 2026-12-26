import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { requestContactByHandle } from "@/lib/family/interactions";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as { handle?: string };
    const handle = body.handle?.trim() ?? "";
    if (!handle) {
      return NextResponse.json({ error: "Enter a Bluesky handle." }, { status: 400 });
    }
    const result = await requestContactByHandle(session, handle);
    return NextResponse.json(result);
  } catch (error) {
    return familyErrorResponse(error);
  }
}
