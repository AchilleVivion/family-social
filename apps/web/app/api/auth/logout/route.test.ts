import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/atproto/oauth", () => ({
  signOutAtproto: vi.fn(),
}));

import { signOutAtproto } from "@/lib/atproto/oauth";
import { POST } from "./route";

describe("POST /api/auth/logout", () => {
  it("clears the session", async () => {
    vi.mocked(signOutAtproto).mockResolvedValue();
    const response = await POST();
    expect(signOutAtproto).toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});
