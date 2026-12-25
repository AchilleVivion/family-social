import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { requireMembership } from "@/lib/family/groups";
import { hostBlob } from "@/lib/family/host";
import { familyErrorResponse } from "@/lib/family/http";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const params = new URL(request.url).searchParams;
    const group = params.get("group") ?? "";
    const space = params.get("space") ?? "";
    const repo = params.get("repo") ?? "";
    const cid = params.get("cid") ?? "";
    if (!group || !space || !repo || !cid) {
      return NextResponse.json({ error: "Missing blob parameters." }, { status: 400 });
    }
    await requireMembership(session, group);
    const upstream = await hostBlob(session, { group, space, repo, cid });
    if (!upstream.ok) {
      return NextResponse.json({ error: "Photo is not available." }, { status: upstream.status });
    }
    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/octet-stream",
        "cache-control": "private, max-age=60",
      },
    });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
