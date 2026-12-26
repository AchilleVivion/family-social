import { NextResponse } from "next/server";
import { getSignedInProfile } from "@/lib/atproto/oauth";

export async function GET() {
  try {
    const profile = await getSignedInProfile();
    if (!profile) {
      return NextResponse.json({ signedIn: false });
    }
    return NextResponse.json({
      signedIn: true,
      did: profile.did,
      handle: profile.handle,
    });
  } catch {
    return NextResponse.json({ signedIn: false });
  }
}
