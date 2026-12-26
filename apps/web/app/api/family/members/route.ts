import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { listGroupMembersForViewer, removeMemberFromGroup } from "@/lib/family/interactions";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const group = new URL(request.url).searchParams.get("group") ?? "";
    if (!group.startsWith("did:")) {
      return NextResponse.json({ error: "Choose a group." }, { status: 400 });
    }
    const data = await listGroupMembersForViewer(session, group);
    return NextResponse.json(data);
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const body = (await request.json()) as { group?: string; member?: string };
    const group = body.group?.trim() ?? "";
    const member = body.member?.trim() ?? "";
    if (!group.startsWith("did:")) {
      return NextResponse.json({ error: "Choose a group." }, { status: 400 });
    }
    if (!member.startsWith("did:")) {
      return NextResponse.json({ error: "Choose a member to remove." }, { status: 400 });
    }
    await removeMemberFromGroup(session, group, member);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
