import { connection, NextResponse } from "next/server";
import { getVapidPublicKey, pushIsConfigured } from "@/lib/push/config";

export async function GET() {
  await connection();
  const publicKey = getVapidPublicKey();
  return NextResponse.json({
    configured: Boolean(publicKey && pushIsConfigured()),
    publicKey: publicKey && pushIsConfigured() ? publicKey : null,
  });
}
