import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { clearMomentReaction, reactToMoment } from "@/lib/family/interactions";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as {
      group?: string;
      moment?: string;
      emoji?: string;
    };
    const group = body.group?.trim() ?? "";
    const moment = body.moment?.trim() ?? "";
    if (!group.startsWith("did:") || !moment) {
      return NextResponse.json({ error: "Choose a moment." }, { status: 400 });
    }
    if (!body.emoji) {
      await clearMomentReaction(session, group, moment);
      return NextResponse.json({ ok: true });
    }
    await reactToMoment(session, group, moment, body.emoji);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
