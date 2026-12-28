import { resolveHandleForDid } from "@/lib/atproto/identity";
import type { MemberSession } from "@/lib/atproto/session";
import {
  listContactRelations,
  peerContactRelation,
  saveContactRelation,
  type ContactRelation,
} from "./contact-state";
import { createMemberSpaceRecord, deleteMemberSpaceRecord, putMemberSpaceRecord } from "./groups";
import {
  CONTACT_DECLINED_COLLECTION,
  CONTACT_INBOX_SPACE_KEY,
  CONTACT_INBOX_SPACE_TYPE,
  CONTACT_MEMBER_COLLECTION,
  CONTACT_MESSAGE_COLLECTION,
  CONTACT_REQUEST_COLLECTION,
  CONTACT_SPACE_TYPE,
  MEMBERSPACE_MEMBER_COLLECTION,
  MEMBERSPACE_POLICY,
  SPACE_POLICY_COLLECTION,
  contactInboxSpaceUri,
  contactSpaceUri,
  didRecordKey,
  recordKeyDid,
  spaceAuthority,
} from "./lexicons";
import {
  forgetSpaceCredential,
  isSpaceMissing,
  listSpaceRepoRecords,
  listSpaceWriters,
  ownProcedure,
  ownQuery,
  spaceCredential,
  xrpcCode,
  type SpaceRecordEntry,
} from "./space-access";

export const CONTACT_REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REDELIVER_MS = 30 * 60 * 1000;
const MAX_REQUESTS = 50;
const PRIVACY_ERROR = "This contact chat is not limited to the two of you, so FamilySocial will not use it.";

type Policy = {
  $type?: string;
  publicRead?: boolean;
  publicWrite?: boolean;
  publishPolicy?: boolean;
  publishMembers?: boolean;
};

type Member = { did: string; read?: boolean; write?: boolean };

export type DirectChat = { peerDid: string; space: string };

export type IncomingContactRequest = {
  did: string;
  handle: string;
  space: string;
  createdAt: string;
};

export function contactSpacePolicy() {
  return {
    $type: MEMBERSPACE_POLICY,
    publicRead: false,
    publicWrite: false,
    publishPolicy: true,
    publishMembers: true,
  };
}

function isPrivatePolicy(policy: Policy | undefined): boolean {
  return (
    policy?.$type === MEMBERSPACE_POLICY &&
    policy.publicRead !== true &&
    policy.publicWrite !== true &&
    policy.publishPolicy === true &&
    policy.publishMembers === true
  );
}

function onlyPeer(members: Member[], owner: string, peer: string): boolean {
  const others = members.filter((member) => member.did !== owner);
  return (
    others.length === 1 &&
    others[0]?.did === peer &&
    others[0].read === true &&
    others[0].write === true
  );
}

export function isDirectRelation(relation: ContactRelation | undefined): boolean {
  return Boolean(relation?.direct) && relation?.status !== "removed";
}

export function directChatFor(selfDid: string, relation: ContactRelation): DirectChat {
  const peerDid = relation.peerDid;
  return {
    peerDid,
    space: relation.status === "joined" ? contactSpaceUri(peerDid, selfDid) : contactSpaceUri(selfDid, peerDid),
  };
}

export async function ensureContactInbox(session: MemberSession): Promise<void> {
  try {
    await ownProcedure(session, "com.atproto.space.createSpace", {
      spaceType: CONTACT_INBOX_SPACE_TYPE,
      skey: CONTACT_INBOX_SPACE_KEY,
      policy: { $type: MEMBERSPACE_POLICY, publicRead: false, publicWrite: true },
    });
  } catch (error) {
    if (xrpcCode(error) === "SpaceAlreadyExists") return;
    throw error;
  }
}

async function deleteOwnSpace(session: MemberSession, space: string): Promise<void> {
  forgetSpaceCredential(session.did, space);
  try {
    await ownProcedure(session, "com.atproto.space.deleteSpace", { space });
  } catch (error) {
    if (!isSpaceMissing(error)) throw error;
  }
}

async function clearOwnRecords(session: MemberSession, space: string): Promise<void> {
  forgetSpaceCredential(session.did, space);
  await ownProcedure(session, "com.atproto.space.clearRecords", { space, repo: session.did });
}

async function dropOutgoingRequest(session: MemberSession, peerDid: string): Promise<void> {
  try {
    await deleteMemberSpaceRecord(
      session,
      contactInboxSpaceUri(peerDid),
      CONTACT_REQUEST_COLLECTION,
      "self",
    );
  } catch {
    // The request expires on its own.
  }
}

async function deliverRequest(session: MemberSession, peerDid: string, createdAt: string): Promise<void> {
  await putMemberSpaceRecord(session, contactInboxSpaceUri(peerDid), CONTACT_REQUEST_COLLECTION, "self", {
    space: contactSpaceUri(session.did, peerDid),
    createdAt,
    deliveredAt: new Date().toISOString(),
  });
}

/** Creates a fresh private Space for `peerDid` and leaves a request in their mailbox. */
export async function sendDirectRequest(
  session: MemberSession,
  peerDid: string,
  previous?: ContactRelation,
): Promise<ContactRelation> {
  if (previous && isDirectRelation(previous) && previous.status === "joined") {
    await clearOwnRecords(session, directChatFor(session.did, previous).space);
  }
  const space = contactSpaceUri(session.did, peerDid);
  await deleteOwnSpace(session, space);
  await ownProcedure(session, "com.atproto.space.createSpace", {
    spaceType: CONTACT_SPACE_TYPE,
    skey: didRecordKey(peerDid),
    policy: contactSpacePolicy(),
  });
  await ownProcedure(session, "com.atproto.memberspace.putMembers", {
    space,
    members: [{ did: peerDid, read: true, write: true }],
  });
  const createdAt = new Date().toISOString();
  await deliverRequest(session, peerDid, createdAt);
  const relation: ContactRelation = {
    peerDid,
    peerHandle: (await resolveHandleForDid(peerDid)) || peerDid,
    direct: true,
    status: "pending",
    createdAt,
  };
  await saveContactRelation(session, relation);
  return relation;
}

/** Confirms that only the two contacts can read or write the chat Space. */
export async function verifyDirectChat(session: MemberSession, chat: DirectChat): Promise<void> {
  const owner = spaceAuthority(chat.space);
  const peer = owner === session.did ? chat.peerDid : session.did;
  if (owner !== session.did && owner !== chat.peerDid) throw new Error(PRIVACY_ERROR);
  if (chat.space !== contactSpaceUri(owner, peer)) throw new Error(PRIVACY_ERROR);

  if (owner === session.did) {
    const [{ policy }, { members }] = await Promise.all([
      ownQuery<{ policy?: Policy }>(session, "com.atproto.space.getSpace", { space: chat.space }),
      ownQuery<{ members?: Member[] }>(session, "com.atproto.memberspace.listMembers", {
        space: chat.space,
        limit: 10,
      }),
    ]);
    if (!isPrivatePolicy(policy) || !onlyPeer(members ?? [], owner, peer)) {
      throw new Error(PRIVACY_ERROR);
    }
    return;
  }

  await spaceCredential(session, chat.space);
  const [policies, members] = await Promise.all([
    listSpaceRepoRecords(session, chat.space, owner, SPACE_POLICY_COLLECTION, 1),
    listSpaceRepoRecords(session, chat.space, owner, MEMBERSPACE_MEMBER_COLLECTION, 10),
  ]);
  const policy = policies[0]?.value.policy as Policy | undefined;
  const listed = members.map((record) => ({
    did: recordKeyDid(record.rkey),
    read: record.value.read === true,
    write: record.value.write === true,
  }));
  if (!isPrivatePolicy(policy) || !onlyPeer(listed, owner, peer)) {
    throw new Error(PRIVACY_ERROR);
  }
}

async function hasJoined(
  session: MemberSession,
  space: string,
  did: string,
  requestedAt?: string,
): Promise<boolean> {
  const [record] = await listSpaceRepoRecords(session, space, did, CONTACT_MEMBER_COLLECTION, 1);
  if (typeof record?.value.acceptedAt !== "string") return false;
  return requestedAt === undefined || record.value.requestedAt === requestedAt;
}

function expired(createdAt: string): boolean {
  const at = Date.parse(createdAt);
  return !Number.isFinite(at) || Date.now() - at > CONTACT_REQUEST_TTL_MS;
}

async function incomingRequest(
  session: MemberSession,
  inbox: string,
  sender: string,
): Promise<{ space: string; createdAt: string } | null> {
  const [record] = await listSpaceRepoRecords(session, inbox, sender, CONTACT_REQUEST_COLLECTION, 1);
  const space = record?.value.space;
  const createdAt = record?.value.createdAt;
  if (space !== contactSpaceUri(sender, session.did) || typeof createdAt !== "string") return null;
  if (expired(createdAt)) return null;
  return { space, createdAt };
}

async function declinedRequests(session: MemberSession, inbox: string): Promise<Map<string, string>> {
  const records = await listSpaceRepoRecords(session, inbox, session.did, CONTACT_DECLINED_COLLECTION);
  return new Map(
    records.map((record) => [recordKeyDid(record.rkey), String(record.value.requestedAt ?? "")]),
  );
}

export async function listIncomingContactRequests(
  session: MemberSession,
): Promise<IncomingContactRequest[]> {
  const inbox = contactInboxSpaceUri(session.did);
  let writers: string[];
  try {
    writers = await listSpaceWriters(session, inbox);
  } catch (error) {
    if (!isSpaceMissing(error)) throw error;
    await ensureContactInbox(session);
    return [];
  }
  const senders = writers.filter((did) => did !== session.did);
  if (senders.length === 0) return [];

  const [relations, declined] = await Promise.all([
    listContactRelations(session),
    declinedRequests(session, inbox),
  ]);
  const byPeer = new Map(relations.map((relation) => [relation.peerDid, relation]));
  const candidates = senders
    .filter((did) => {
      const relation = byPeer.get(did);
      return !(relation && isDirectRelation(relation) && relation.status !== "pending");
    })
    .slice(-MAX_REQUESTS);

  const found = await Promise.all(
    candidates.map(async (did): Promise<IncomingContactRequest | null> => {
      try {
        const request = await incomingRequest(session, inbox, did);
        if (!request) return null;
        if ((declined.get(did) ?? "") >= request.createdAt) return null;
        const relation = byPeer.get(did);
        if (relation?.status === "removed" && relation.createdAt >= request.createdAt) return null;
        return { did, handle: (await resolveHandleForDid(did)) || did, ...request };
      } catch {
        return null;
      }
    }),
  );
  return found.filter((item): item is IncomingContactRequest => item !== null);
}

async function dismissIncoming(session: MemberSession, sender: string): Promise<void> {
  try {
    await ownProcedure(session, "com.atproto.space.removeWriter", {
      space: contactInboxSpaceUri(session.did),
      repo: sender,
    });
  } catch {
    // Contact state already hides this request.
  }
}

async function requireIncoming(session: MemberSession, sender: string) {
  if (!sender.startsWith("did:") || sender === session.did) {
    throw new Error("That contact request is no longer waiting.");
  }
  const request = await incomingRequest(session, contactInboxSpaceUri(session.did), sender);
  if (!request) throw new Error("That contact request is no longer waiting.");
  return request;
}

export async function acceptDirectRequest(session: MemberSession, sender: string): Promise<void> {
  const request = await requireIncoming(session, sender);
  const chat = { peerDid: sender, space: request.space };
  try {
    await spaceCredential(session, chat.space, true);
  } catch (error) {
    if (isSpaceMissing(error)) throw new Error("That contact request is no longer waiting.");
    throw error;
  }
  await verifyDirectChat(session, chat);

  const relations = await listContactRelations(session);
  const mine = relations.find((relation) => relation.peerDid === sender);
  if (mine && isDirectRelation(mine) && mine.status === "pending") {
    await deleteOwnSpace(session, contactSpaceUri(session.did, sender));
    await dropOutgoingRequest(session, sender);
  }

  await clearOwnRecords(session, chat.space);
  const acceptedAt = new Date().toISOString();
  await putMemberSpaceRecord(session, chat.space, CONTACT_MEMBER_COLLECTION, "self", {
    acceptedAt,
    requestedAt: request.createdAt,
  });
  await saveContactRelation(session, {
    peerDid: sender,
    peerHandle: (await resolveHandleForDid(sender)) || sender,
    direct: true,
    status: "joined",
    createdAt: acceptedAt,
  });
  await dismissIncoming(session, sender);
}

export async function declineDirectRequest(session: MemberSession, sender: string): Promise<void> {
  const request = await requireIncoming(session, sender);
  await putMemberSpaceRecord(
    session,
    contactInboxSpaceUri(session.did),
    CONTACT_DECLINED_COLLECTION,
    didRecordKey(sender),
    { requestedAt: request.createdAt },
  );
  await dismissIncoming(session, sender);
}

async function redeliver(session: MemberSession, relation: ContactRelation): Promise<void> {
  if (expired(relation.createdAt)) return;
  const [record] = await listSpaceRepoRecords(
    session,
    contactInboxSpaceUri(relation.peerDid),
    session.did,
    CONTACT_REQUEST_COLLECTION,
    1,
  );
  const deliveredAt = Date.parse(String(record?.value.deliveredAt ?? ""));
  if (Number.isFinite(deliveredAt) && Date.now() - deliveredAt < REDELIVER_MS) return;
  await deliverRequest(session, relation.peerDid, relation.createdAt);
}

async function removedByPeer(session: MemberSession, relation: ContactRelation): Promise<boolean> {
  try {
    const theirs = await peerContactRelation(relation.peerDid, session.did);
    return theirs?.status === "removed" && theirs.createdAt >= relation.createdAt;
  } catch {
    return false;
  }
}

async function closeDirectChat(session: MemberSession, chat: DirectChat): Promise<void> {
  if (spaceAuthority(chat.space) === session.did) {
    await deleteOwnSpace(session, chat.space);
    await dropOutgoingRequest(session, chat.peerDid);
  } else {
    await clearOwnRecords(session, chat.space);
  }
}

async function markRemoved(session: MemberSession, relation: ContactRelation): Promise<ContactRelation> {
  const next: ContactRelation = { ...relation, status: "removed", createdAt: new Date().toISOString() };
  await saveContactRelation(session, next);
  return next;
}

/**
 * Brings one direct relation up to date: notices acceptance, redelivers a
 * pending request, and closes a chat the other person removed.
 */
export async function syncDirectRelation(
  session: MemberSession,
  relation: ContactRelation,
): Promise<ContactRelation> {
  if (!isDirectRelation(relation)) return relation;
  const chat = directChatFor(session.did, relation);

  if (await removedByPeer(session, relation)) {
    await closeDirectChat(session, chat);
    return markRemoved(session, relation);
  }

  if (relation.status === "pending") {
    if (await hasJoined(session, chat.space, chat.peerDid, relation.createdAt)) {
      const next: ContactRelation = { ...relation, status: "accepted", createdAt: new Date().toISOString() };
      await saveContactRelation(session, next);
      await dropOutgoingRequest(session, chat.peerDid);
      return next;
    }
    await redeliver(session, relation);
    return relation;
  }

  if (relation.status === "joined") {
    try {
      await spaceCredential(session, chat.space);
    } catch (error) {
      if (!isSpaceMissing(error)) throw error;
      await clearOwnRecords(session, chat.space);
      return markRemoved(session, relation);
    }
  }
  return relation;
}

export async function removeDirectContact(
  session: MemberSession,
  relation: ContactRelation | undefined,
  peerDid: string,
): Promise<void> {
  if (relation && isDirectRelation(relation)) {
    await closeDirectChat(session, directChatFor(session.did, relation));
  }
  await dismissIncoming(session, peerDid);
}

/** Whether the two people are connected right now. */
export async function directChatIsOpen(session: MemberSession, relation: ContactRelation): Promise<boolean> {
  if (!isDirectRelation(relation) || relation.status === "pending") return false;
  const chat = directChatFor(session.did, relation);
  const joiner = relation.status === "joined" ? session.did : chat.peerDid;
  return hasJoined(session, chat.space, joiner);
}

function isMessageFor(record: SpaceRecordEntry, recipient: string): boolean {
  return (
    typeof record.value.text === "string" &&
    record.value.text.length > 0 &&
    record.value.recipient === recipient &&
    typeof record.value.createdAt === "string"
  );
}

export async function listDirectMessages(
  session: MemberSession,
  chat: DirectChat,
  limit?: number,
): Promise<SpaceRecordEntry[]> {
  const [mine, theirs] = await Promise.all([
    listSpaceRepoRecords(session, chat.space, session.did, CONTACT_MESSAGE_COLLECTION, limit),
    listSpaceRepoRecords(session, chat.space, chat.peerDid, CONTACT_MESSAGE_COLLECTION, limit),
  ]);
  return [
    ...mine.filter((record) => isMessageFor(record, chat.peerDid)),
    ...theirs.filter((record) => isMessageFor(record, session.did)),
  ].sort((a, b) => {
    const left = typeof a.value.createdAt === "string" ? a.value.createdAt : "";
    const right = typeof b.value.createdAt === "string" ? b.value.createdAt : "";
    return left.localeCompare(right);
  });
}

const verified = new Map<string, number>();
const VERIFY_CACHE_MS = 60 * 1000;

export function clearDirectChatChecks(): void {
  verified.clear();
}

/** The latest message of an open chat, for the inbox. */
export async function latestDirectMessage(
  session: MemberSession,
  chat: DirectChat,
): Promise<SpaceRecordEntry | null> {
  const key = `${session.did} ${chat.space}`;
  if ((verified.get(key) ?? 0) < Date.now()) {
    await verifyDirectChat(session, chat);
    const owner = spaceAuthority(chat.space);
    const joiner = owner === session.did ? chat.peerDid : session.did;
    if (!(await hasJoined(session, chat.space, joiner))) return null;
    if (verified.size > 500) verified.clear();
    verified.set(key, Date.now() + VERIFY_CACHE_MS);
  }
  const messages = await listDirectMessages(session, chat, 1);
  return messages.at(-1) ?? null;
}

export async function sendDirectMessage(
  session: MemberSession,
  chat: DirectChat,
  text: string,
): Promise<{ uri: string; cid: string }> {
  return createMemberSpaceRecord(session, chat.space, CONTACT_MESSAGE_COLLECTION, {
    text,
    recipient: chat.peerDid,
    createdAt: new Date().toISOString(),
  });
}
