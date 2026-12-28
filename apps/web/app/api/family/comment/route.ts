import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { commentOnMoment } from "@/lib/family/interactions";
import { notifyMomentComment, notifyQuietly } from "@/lib/push/notify";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as {
      group?: string;
      moment?: string;
      text?: string;
    };
    const group = body.group?.trim() ?? "";
    const moment = body.moment?.trim() ?? "";
    const text = body.text ?? "";
    if (!group.startsWith("did:") || !moment) {
      return NextResponse.json({ error: "Choose a moment." }, { status: 400 });
    }
    await commentOnMoment(session, group, moment, text);
    await notifyQuietly(() => notifyMomentComment(session, group, moment, text));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
