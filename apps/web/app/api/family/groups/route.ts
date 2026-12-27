import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { removeGroupAsAdmin } from "@/lib/family/conversations";
import { leaveGroupAsMember } from "@/lib/family/interactions";
import { createFamilyGroup } from "@/lib/family/groups";
import { familyErrorResponse } from "@/lib/family/http";
import { requireGroupHostUrl } from "@/lib/family/host";
import type { GroupKind } from "@/lib/family/types";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as {
      displayName?: string;
      address?: string;
      kind?: GroupKind;
      inviteCode?: string;
    };
    const displayName = body.displayName?.trim() ?? "";
    const kind = body.kind === "messenger-only" ? "messenger-only" : "famileo";
    if (!displayName) {
      return NextResponse.json({ error: "displayName is required" }, { status: 400 });
    }
    const result = await createFamilyGroup(session, {
      displayName,
      kind,
      inviteCode: body.inviteCode,
      hostUrl: requireGroupHostUrl(),
    });
    return NextResponse.json(result);
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const group =
      new URL(request.url).searchParams.get("group")?.trim() ||
      ((await request.json().catch(() => ({}))) as { group?: string }).group?.trim() ||
      "";
    if (!group.startsWith("did:")) {
      return NextResponse.json({ error: "Choose a group." }, { status: 400 });
    }
    const leave = new URL(request.url).searchParams.get("leave") === "1";
    if (leave) {
      await leaveGroupAsMember(session, group);
    } else {
      await removeGroupAsAdmin(session, group);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
