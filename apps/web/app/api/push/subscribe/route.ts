import { connection, NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { pushIsConfigured } from "@/lib/push/config";
import {
  deletePushSubscription,
  parsePushSubscription,
  savePushSubscription,
} from "@/lib/push/subscription";

export async function POST(request: Request) {
  try {
    await connection();
    const session = await requireMemberSession(request);
    if (!pushIsConfigured()) {
      return NextResponse.json(
        { error: "Phone notifications are not set up on this server yet." },
        { status: 503 },
      );
    }
    const body = (await request.json()) as unknown;
    const subscription = parsePushSubscription(body);
    if (!subscription) {
      return NextResponse.json({ error: "That phone notification subscription is not valid." }, { status: 400 });
    }
    await savePushSubscription(session, subscription);
    return NextResponse.json({ ok: true, subscribed: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json().catch(() => ({}))) as { endpoint?: string };
    const endpoint = body.endpoint?.trim() ?? "";
    if (!endpoint) {
      return NextResponse.json({ error: "Choose a phone notification subscription." }, { status: 400 });
    }
    await deletePushSubscription(session, endpoint);
    return NextResponse.json({ ok: true, subscribed: false });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
