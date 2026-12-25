import { describe, expect, it } from "vitest";
import { AuthRequiredError, ScopeError } from "@/lib/atproto/session";
import { HostError } from "./host";
import { familyErrorResponse } from "./http";

describe("familyErrorResponse", () => {
  it("maps auth, host, and generic errors", async () => {
    const auth = familyErrorResponse(new AuthRequiredError());
    expect(auth.status).toBe(401);

    const scope = familyErrorResponse(new ScopeError());
    expect(scope.status).toBe(403);

    const host = familyErrorResponse(new HostError(403, "NotAMember", "nope"));
    expect(host.status).toBe(403);
    await expect(host.json()).resolves.toEqual({ error: "nope", code: "NotAMember" });

    const generic = familyErrorResponse("boom");
    expect(generic.status).toBe(500);
  });
});
