import { NextResponse } from "next/server";
import { requireMemberSession } from "@/lib/atproto/session";
import { updateConversationAppearance } from "@/lib/family/conversations";
import { familyErrorResponse } from "@/lib/family/http";

export async function POST(request: Request) {
  try {
    const session = await requireMemberSession(request);
    const contentType = request.headers.get("content-type") ?? "";
    let chatId = "";
    let name = "";
    let icon = "";
    let avatar: { bytes: Buffer; mimeType: string } | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      chatId = String(form.get("chat") ?? "").trim();
      name = String(form.get("name") ?? "").trim();
      icon = String(form.get("icon") ?? "").trim();
      const photo = form.get("avatar");
      if (photo instanceof File && photo.size > 0) {
        avatar = {
          bytes: Buffer.from(await photo.arrayBuffer()),
          mimeType: photo.type || "image/jpeg",
        };
      }
    } else {
      const body = (await request.json()) as {
        chat?: string;
        name?: string;
        icon?: string;
      };
      chatId = body.chat?.trim() ?? "";
      name = body.name?.trim() ?? "";
      icon = body.icon?.trim() ?? "";
    }

    if (!chatId) {
      return NextResponse.json({ error: "Choose a conversation." }, { status: 400 });
    }
    const pref = await updateConversationAppearance(session, {
      chatId,
      name,
      icon,
      avatar,
    });
    return NextResponse.json({ ok: true, pref });
  } catch (error) {
    return familyErrorResponse(error);
  }
}
