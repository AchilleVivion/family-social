import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./host", () => ({
  hostQuery: vi.fn(),
  hostProcedure: vi.fn(),
  groupSpaceProcedure: vi.fn(),
  groupSpaceQuery: vi.fn(),
  groupUploadBlob: vi.fn(),
  resolveHostHandle: vi.fn(),
  requireGroupHostUrl: vi.fn(() => "https://family-social-group-host.fly.dev"),
  HostError: class HostError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

vi.mock("@/lib/atproto/session", () => ({
  pdsJson: vi.fn().mockResolvedValue({}),
  getServiceAuthToken: vi.fn().mockResolvedValue("svc"),
}));

vi.mock("./prefs", () => ({
  saveConversationPref: vi.fn().mockResolvedValue(undefined),
}));

import { hostProcedure, hostQuery } from "./host";
import {
  isConversationIcon,
  removeGroupAsAdmin,
  updateConversationAppearance,
} from "./conversations";

const FAMILY = "did:plc:nl5y4jupavzzoztaodxcmm5k";

function session() {
  return {
    did: "did:plc:me",
    handle: "me.bsky.social",
    scope: "atproto transition:generic",
    dpopJwk: {},
    oauth: { fetchHandler: vi.fn() },
  } as never;
}

function mockGroup(admin = true) {
  vi.mocked(hostQuery).mockImplementation(async (_session, method) => {
    if (method === "org.atgrp.internal.getActorGroups") {
      return {
        groups: [
          {
            did: FAMILY,
            handle: "the-family.family-social-group-host.fly.dev",
            displayName: "The Family",
            memberCount: 2,
          },
        ],
      };
    }
    if (method === "org.atgrp.internal.getGroup") {
      return {
        group: {
          did: FAMILY,
          handle: "the-family.family-social-group-host.fly.dev",
          displayName: "The Family",
          description: "Everyone",
          memberCount: 2,
          viewer: {
            member: true,
            roles: admin ? [{ role: "admin" }] : [{ role: "member" }],
            actions: admin ? ["group.configure"] : [],
          },
        },
        spaces: [
          {
            uri: `at:space/${FAMILY}/social.grain.group.pool/self`,
            spaceType: "social.grain.group.pool",
          },
        ],
      };
    }
    return {};
  });
}

describe("conversation updates", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGroup();
  });

  it("accepts a single emoji icon", () => {
    expect(isConversationIcon("🏠")).toBe(true);
    expect(isConversationIcon("not an icon")).toBe(false);
  });

  it("saves a conversation name", async () => {
    await expect(
      updateConversationAppearance(session(), {
        chatId: `group:${FAMILY}`,
        name: "Family chat",
        icon: "🏠",
      }),
    ).resolves.toMatchObject({ name: "Family chat" });
  });

  it("lets an administrator delete a group", async () => {
    vi.mocked(hostProcedure).mockResolvedValue({ tombstoned: true });
    await expect(removeGroupAsAdmin(session(), FAMILY)).resolves.toBeUndefined();
    expect(hostProcedure).toHaveBeenCalledWith(
      expect.anything(),
      "org.atgrp.internal.deleteGroup",
      { group: FAMILY },
    );
  });

  it("refuses deletion when the viewer is not an administrator", async () => {
    mockGroup(false);
    await expect(removeGroupAsAdmin(session(), FAMILY)).rejects.toThrow(/administrator/);
  });

  it("rejects a blank or invalid conversation update", async () => {
    await expect(
      updateConversationAppearance(session(), { chatId: `group:${FAMILY}`, name: "  " }),
    ).rejects.toThrow(/name/);
    await expect(
      updateConversationAppearance(session(), {
        chatId: "contact:did:plc:them",
        name: "Priya",
        icon: "not-an-icon",
      }),
    ).rejects.toThrow(/emoji/);
  });

  it("wraps a host failure when deleting a group", async () => {
    vi.mocked(hostProcedure).mockRejectedValue(new Error("denied"));
    await expect(removeGroupAsAdmin(session(), FAMILY)).rejects.toThrow(/could not remove/);
  });
});
