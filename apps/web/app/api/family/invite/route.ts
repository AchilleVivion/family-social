import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import {
  acceptGroupInvite,
  declineGroupInvite,
  inviteMemberToGroup,
} from "@/lib/family/interactions";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as {
      group?: string;
      handle?: string;
      accept?: boolean;
      decline?: boolean;
    };
    const group = body.group?.trim() ?? "";
    if (!group.startsWith("did:")) {
      return NextResponse.json({ error: "Choose a group." }, { status: 400 });
    }
    if (body.accept) {
      await acceptGroupInvite(session, group);
      return NextResponse.json({ ok: true });
    }
    if (body.decline) {
      await declineGroupInvite(session, group);
      return NextResponse.json({ ok: true });
    }
    const handle = body.handle?.trim() ?? "";
    if (!handle) {
      return NextResponse.json({ error: "Choose a contact or enter a handle." }, { status: 400 });
    }
    await inviteMemberToGroup(session, group, handle);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
