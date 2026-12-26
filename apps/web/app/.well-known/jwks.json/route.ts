import { NextResponse } from "next/server";
import { getClientJwks } from "@/lib/atproto/client";

export async function GET() {
  return NextResponse.json(await getClientJwks(), {
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=60",
    },
  });
}
