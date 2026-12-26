import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { loadMessengerInbox } from "@/lib/family/inbox";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const data = await loadMessengerInbox(session);
    return NextResponse.json(data, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
