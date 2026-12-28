import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { loadReadState, saveReadOpen } from "@/lib/family/unread";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const data = await loadReadState(session);
    return NextResponse.json(data, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as {
      target?: string;
      chat?: string;
      openedAt?: string;
    };
    const data = await saveReadOpen(session, {
      target: body.target,
      chatId: body.chat,
      openedAt: body.openedAt,
    });
    return NextResponse.json(data, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof Error && /Choose/.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return familyErrorResponse(error);
  }
}
