import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { loadThread, sendChatMessage } from "@/lib/family/chat";
import { familyErrorResponse } from "@/lib/family/http";
import { notifyNewMessage, notifyQuietly } from "@/lib/push/notify";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const chat = new URL(request.url).searchParams.get("chat") ?? "";
    if (!chat) {
      return NextResponse.json({ error: "chat is required" }, { status: 400 });
    }
    const data = await loadThread(session, chat);
    return NextResponse.json(data);
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as { chat?: string; text?: string };
    const chat = body.chat?.trim() ?? "";
    const text = body.text?.trim() ?? "";
    if (!chat || !text) {
      return NextResponse.json({ error: "chat and text are required" }, { status: 400 });
    }
    const written = await sendChatMessage(session, chat, text);
    await notifyQuietly(() => notifyNewMessage(session, chat, text));
    return NextResponse.json({ ok: true, uri: written.uri, cid: written.cid });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
