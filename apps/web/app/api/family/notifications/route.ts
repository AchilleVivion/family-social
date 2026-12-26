import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { loadNotifications } from "@/lib/family/notifications";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const data = await loadNotifications(session);
    return NextResponse.json(data, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
