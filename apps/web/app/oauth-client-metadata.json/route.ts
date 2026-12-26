import { NextResponse } from "next/server";
import { originFromRequest } from "@/lib/config";
import { buildClientMetadata } from "@/lib/atproto/client";

export async function GET(request: Request) {
  const origin = originFromRequest(request);
  return NextResponse.json(buildClientMetadata(origin), {
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=60",
    },
  });
}
