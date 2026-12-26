import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { familyErrorResponse } from "@/lib/family/http";
import { listGroupMembersForViewer } from "@/lib/family/interactions";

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
