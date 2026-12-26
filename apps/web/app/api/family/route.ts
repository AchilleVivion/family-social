import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { loadBootstrap } from "@/lib/family/bootstrap";
import { familyErrorResponse } from "@/lib/family/http";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const data = await loadBootstrap(session);
    return NextResponse.json(data);
  } catch (error) {
    return familyErrorResponse(error);
  }
}
