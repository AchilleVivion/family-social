import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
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
    const address = body.address?.trim() ?? "";
    const kind = body.kind === "messenger-only" ? "messenger-only" : "famileo";
    if (!displayName || !address) {
      return NextResponse.json(
        { error: "displayName and address are required" },
        { status: 400 },
      );
    }
    const result = await createFamilyGroup(session, {
      displayName,
      address,
      kind,
      inviteCode: body.inviteCode,
      hostUrl: requireGroupHostUrl(),
    });
    return NextResponse.json(result);
  } catch (error) {
    return familyErrorResponse(error);
  }
}
