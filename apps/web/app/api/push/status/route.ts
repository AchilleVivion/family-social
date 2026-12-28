import { connection, NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { pushIsConfigured } from "@/lib/push/config";
import { listOwnPushSubscriptions } from "@/lib/push/subscription";

export async function GET(request: Request) {
  try {
    await connection();
    const session = await requireMemberSession(request);
    const configured = pushIsConfigured();
    let subscribed = false;
    if (configured) {
      try {
        subscribed = (await listOwnPushSubscriptions(session)).length > 0;
      } catch {
        subscribed = false;
      }
    }
    return NextResponse.json({ configured, subscribed });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
