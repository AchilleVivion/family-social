import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/family/authors", () => ({
  authorName: vi.fn(async () => "alex.bsky.social"),
}));
vi.mock("@/lib/family/groups", () => ({
  listMembers: vi.fn(),
  loadMembershipGroups: vi.fn(),
  ensureGroupSpaces: vi.fn(),
  listSpaceRecords: vi.fn(),
}));
vi.mock("./send", () => ({
  previewText: (value: string) => value.trim().replace(/\s+/g, " "),
  sendPushToDid: vi.fn(),
  sendPushToDids: vi.fn(),
}));

import { ensureGroupSpaces, listMembers, listSpaceRecords, loadMembershipGroups } from "@/lib/family/groups";
import {
  notifyContactAccepted,
  notifyContactRequest,
  notifyMomentComment,
  notifyNewMessage,
  notifyQuietly,
} from "./notify";
import { sendPushToDid, sendPushToDids } from "./send";

const session = { did: "did:plc:me", handle: "alex.bsky.social" } as never;

describe("push notify", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("keeps going when a notification task fails", async () => {
    await expect(notifyQuietly(async () => {
      throw new Error("push down");
    })).resolves.toBeUndefined();
  });

  it("notifies a contact and the other group members", async () => {
    await notifyNewMessage(session, "contact:did:plc:priya", "Picnic?");
    expect(sendPushToDid).toHaveBeenCalledWith(
      "did:plc:priya",
      expect.objectContaining({ body: "Picnic?" }),
    );
    vi.mocked(listMembers).mockResolvedValue([
      { did: "did:plc:me", roles: [] },
      { did: "did:plc:them", roles: [] },
    ]);
    await notifyNewMessage(session, "group:did:plc:family", "Hello");
    expect(sendPushToDids).toHaveBeenCalledWith(
      ["did:plc:them"],
      expect.objectContaining({ body: "Hello" }),
    );
    await notifyNewMessage(session, "nope", "Hello");
    await notifyNewMessage(session, "contact:did:plc:me", "Myself");
    await notifyNewMessage({ did: "did:plc:me", handle: "" } as never, "contact:did:plc:priya", "   ");
  });

  it("notifies the invitee of a contact request", async () => {
    await notifyContactRequest(session, "did:plc:them");
    expect(sendPushToDid).toHaveBeenCalledWith(
      "did:plc:them",
      expect.objectContaining({ title: "Contact request" }),
    );
    await notifyContactRequest(session, "did:plc:me");
    await notifyContactRequest({ did: "did:plc:me", handle: "" } as never, "did:plc:them");
    await notifyContactRequest(session, "not-a-did");
  });

  it("notifies the requester after a contact is accepted", async () => {
    await notifyContactAccepted(session, "did:plc:them");
    expect(sendPushToDid).toHaveBeenCalledWith(
      "did:plc:them",
      expect.objectContaining({ title: "Contact accepted" }),
    );
    await notifyContactAccepted(session, "did:plc:me");
    await notifyContactAccepted(session, "not-a-did");
    expect(sendPushToDid).toHaveBeenCalledTimes(1);
  });

  it("notifies the moment author about someone else's comment", async () => {
    vi.mocked(loadMembershipGroups).mockResolvedValue([
      { did: "did:plc:family", momentsSpace: "at:space/family" } as never,
    ]);
    vi.mocked(ensureGroupSpaces).mockResolvedValue({
      group: { did: "did:plc:family", momentsSpace: "at:space/family" },
      blockers: [],
    } as never);
    vi.mocked(listSpaceRecords)
      .mockResolvedValueOnce([{ uri: "at:space/photo", repo: "did:plc:author" } as never])
      .mockResolvedValueOnce([]);
    await notifyMomentComment(session, "did:plc:family", "at:space/photo", "Yum");
    expect(sendPushToDid).toHaveBeenCalledWith(
      "did:plc:author",
      expect.objectContaining({ title: "New comment" }),
    );
  });

  it("skips comment notifications when the moment cannot be notified", async () => {
    vi.mocked(loadMembershipGroups).mockResolvedValue([]);
    await notifyMomentComment(session, "did:plc:missing", "at:space/photo", "Yum");
    expect(sendPushToDid).not.toHaveBeenCalled();

    vi.mocked(loadMembershipGroups).mockResolvedValue([
      { did: "did:plc:family", momentsSpace: "at:space/family" } as never,
    ]);
    vi.mocked(ensureGroupSpaces).mockResolvedValue({ group: { did: "did:plc:family" }, blockers: [] } as never);
    await notifyMomentComment(session, "did:plc:family", "at:space/photo", "Yum");

    vi.mocked(ensureGroupSpaces).mockResolvedValue({
      group: { did: "did:plc:family", momentsSpace: "at:space/family" },
      blockers: [],
    } as never);
    vi.mocked(listSpaceRecords)
      .mockResolvedValueOnce([{ uri: "at:space/photo", repo: "did:plc:me" } as never])
      .mockResolvedValueOnce([]);
    await notifyMomentComment(session, "did:plc:family", "at:space/photo", "Yum");

    vi.mocked(listSpaceRecords).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await notifyMomentComment({ did: "did:plc:me", handle: "" } as never, "did:plc:family", "at:space/photo", "");
    expect(sendPushToDid).not.toHaveBeenCalled();
  });

  it("falls back to the author name and a short comment body", async () => {
    vi.mocked(loadMembershipGroups).mockResolvedValue([
      { did: "did:plc:family", momentsSpace: "at:space/family" } as never,
    ]);
    vi.mocked(ensureGroupSpaces).mockResolvedValue({
      group: { did: "did:plc:family", momentsSpace: "at:space/family" },
      blockers: [],
    } as never);
    vi.mocked(listSpaceRecords)
      .mockResolvedValueOnce([{ uri: "at:space/photo", repo: "did:plc:author" } as never])
      .mockResolvedValueOnce([]);
    await notifyMomentComment({ did: "did:plc:me", handle: "" } as never, "did:plc:family", "at:space/photo", "   ");
    expect(sendPushToDid).toHaveBeenCalledWith(
      "did:plc:author",
      expect.objectContaining({
        body: "alex: commented on your moment",
      }),
    );
  });
});
