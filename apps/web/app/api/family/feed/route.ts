import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { loadFeed, shareMoment } from "@/lib/family/feed";
import { familyErrorResponse } from "@/lib/family/http";
import { HOME_VIEW_ID } from "@/lib/family/lexicons";

export async function GET(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const view = new URL(request.url).searchParams.get("group") || HOME_VIEW_ID;
    const data = await loadFeed(session, view);
    return NextResponse.json(data);
  } catch (error) {
    return familyErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const form = await request.formData();
    const group = String(form.get("group") ?? "");
    const caption = String(form.get("caption") ?? "").trim();
    const photo = form.get("photo");
    if (!group) {
      return NextResponse.json({ error: "Choose a Famileo group." }, { status: 400 });
    }
    if (!caption && !(photo instanceof File && photo.size > 0)) {
      return NextResponse.json({ error: "Write a caption or add a photo." }, { status: 400 });
    }
    const file =
      photo instanceof File && photo.size > 0
        ? { bytes: Buffer.from(await photo.arrayBuffer()), mimeType: photo.type || "image/jpeg" }
        : undefined;
    await shareMoment(session, group, caption, file);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
