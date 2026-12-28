import { displayHandle } from "@/lib/atproto/handle";
import type { MemberSession } from "@/lib/atproto/session";
import { authorName } from "@/lib/family/authors";
import {
  ensureGroupSpaces,
  listMembers,
  listSpaceRecords,
  loadMembershipGroups,
} from "@/lib/family/groups";
import {
  MOMENTS_PHOTO_COLLECTION,
  MOMENTS_POST_COLLECTION,
  parseChatId,
} from "@/lib/family/lexicons";
import { previewText, sendPushToDid, sendPushToDids } from "./send";

/** Keep family writes successful when phone notifications cannot send. */
export async function notifyQuietly(task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch {
    // Messages, contact requests, and comments still succeed without push.
  }
}

export async function notifyNewMessage(
  session: MemberSession,
  chatId: string,
  text: string,
): Promise<void> {
  const parsed = parseChatId(chatId);
  if (!parsed) return;
  const from = displayHandle(session.handle || (await authorName(session.did, new Map())));
  const payload = {
    title: from,
    body: previewText(text) || "New message",
    url: "/",
  };
  if (parsed.kind === "contact") {
    if (parsed.did === session.did) return;
    await sendPushToDid(parsed.did, payload);
    return;
  }
  const members = await listMembers(session, parsed.did);
  const recipients = members.map((member) => member.did).filter((did) => did !== session.did);
  await sendPushToDids(recipients, {
    ...payload,
    title: `${from} in a group chat`,
  });
}

export async function notifyContactRequest(
  session: MemberSession,
  inviteeDid: string,
): Promise<void> {
  if (!inviteeDid.startsWith("did:") || inviteeDid === session.did) return;
  const from = displayHandle(session.handle || (await authorName(session.did, new Map())));
  await sendPushToDid(inviteeDid, {
    title: "Contact request",
    body: `${from} wants to be a contact.`,
    url: "/",
  });
}

export async function notifyContactAccepted(
  session: MemberSession,
  requesterDid: string,
): Promise<void> {
  if (!requesterDid.startsWith("did:") || requesterDid === session.did) return;
  const from = displayHandle(session.handle || (await authorName(session.did, new Map())));
  await sendPushToDid(requesterDid, {
    title: "Contact accepted",
    body: `${from} accepted your contact request.`,
    url: "/",
  });
}

export async function notifyMomentComment(
  session: MemberSession,
  groupDid: string,
  momentId: string,
  text: string,
): Promise<void> {
  const groups = await loadMembershipGroups(session);
  const group = groups.find((item) => item.did === groupDid);
  if (!group) return;
  const ensured = await ensureGroupSpaces(session, group);
  const space = ensured.group?.momentsSpace;
  if (!space) return;
  const records = [
    ...(await listSpaceRecords(session, groupDid, space, MOMENTS_PHOTO_COLLECTION)),
    ...(await listSpaceRecords(session, groupDid, space, MOMENTS_POST_COLLECTION)),
  ];
  const moment = records.find((record) => record.uri === momentId);
  const authorDid = moment?.repo;
  if (!authorDid || authorDid === session.did) return;
  const from = displayHandle(session.handle || (await authorName(session.did, new Map())));
  await sendPushToDid(authorDid, {
    title: "New comment",
    body: `${from}: ${previewText(text) || "commented on your moment"}`,
    url: "/",
  });
}
