import { NextResponse } from "next/server";
import { AuthRequiredError, ScopeError } from "@/lib/atproto/session";
import { HostError } from "./host";

export function familyErrorResponse(error: unknown): NextResponse {
  if (error instanceof AuthRequiredError || error instanceof ScopeError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof HostError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  const message = error instanceof Error ? error.message : "Family data request failed.";
  return NextResponse.json({ error: message }, { status: 500 });
}
