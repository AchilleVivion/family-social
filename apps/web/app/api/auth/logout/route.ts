import { NextResponse } from "next/server";
import { signOutAtproto } from "@/lib/atproto/oauth";

export async function POST() {
  await signOutAtproto();
  return NextResponse.json({ ok: true });
}
