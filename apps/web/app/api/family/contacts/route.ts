import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { requestContactByHandle } from "@/lib/family/interactions";
import { notifyContactAccepted, notifyContactRequest, notifyQuietly } from "@/lib/push/notify";
import { removeContactForBoth } from "@/lib/family/contacts";
import { acceptDirectRequest, declineDirectRequest } from "@/lib/family/direct-contacts";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as { handle?: string };
    const handle = body.handle?.trim() ?? "";
    if (!handle) {
      return NextResponse.json({ error: "Enter a Bluesky handle." }, { status: 400 });
    }
    const result = await requestContactByHandle(session, handle);
    if (result.pending) {
      await notifyQuietly(() => notifyContactRequest(session, result.did));
    }
    return NextResponse.json(result);
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as { did?: string; accept?: boolean; decline?: boolean };
    const did = body.did?.trim() ?? "";
    if (!did.startsWith("did:") || Boolean(body.accept) === Boolean(body.decline)) {
      return NextResponse.json({ error: "Choose a contact request." }, { status: 400 });
    }
    if (body.accept) {
      await acceptDirectRequest(session, did);
      await notifyQuietly(() => notifyContactAccepted(session, did));
    } else await declineDirectRequest(session, did);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const did =
      new URL(request.url).searchParams.get("did")?.trim() ||
      ((await request.json().catch(() => ({}))) as { did?: string }).did?.trim() ||
      "";
    if (!did.startsWith("did:")) {
      return NextResponse.json({ error: "Choose a contact to remove." }, { status: 400 });
    }
    await removeContactForBoth(session, did);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
