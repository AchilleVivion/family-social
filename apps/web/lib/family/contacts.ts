import type { MemberSession } from "@/lib/atproto/session";
import { resolveHandleForDid } from "@/lib/atproto/identity";

import {
  contactChatId,
  contactChatPeer,
  isContactChatDescription,
} from "./lexicons";
import {
  deleteFamilyGroup,
  ejectGroupMember,
  ensureOwnInbox,
  leaveGroup,
  listMembers,
  loadMembershipGroups,
} from "./groups";
import {
  listContactRelations,
  peerContactRelation,
  saveContactRelation,
  type ContactRelation,
} from "./contact-state";
import {
  acceptDirectRequest,
  directChatFor,
  directChatIsOpen,
  ensureContactInbox,
  isDirectRelation,
  listIncomingContactRequests,
  removeDirectContact,
  sendDirectRequest,
  syncDirectRelation,
  verifyDirectChat,
  type DirectChat,
} from "./direct-contacts";
import type { Conversation, FamilyGroup } from "./types";

export type ContactChatResult = {
  /** Always null. Contact chats use one-to-one Spaces, not groups. */
  group: FamilyGroup | null;
  direct?: DirectChat;
  blockers: string[];
};

export const CONTACT_INVITE_PREFIX = "FamilySocial contact request from ";

const PENDING_BLOCKER =
  "The other person is not in this chat yet. They need to accept the contact request from Notifications.";
const INCOMING_BLOCKER =
  "This person sent you a contact request. Accept it from Notifications to chat.";
const REMOVED_BLOCKER = "This contact was removed. Send a new contact request to chat again.";
const GROUP_CONNECTING_BLOCKER = "Connecting this group contact. Try again in a moment.";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function inviterFromContactInvite(message: string | undefined): string | null {
  if (!message?.startsWith(CONTACT_INVITE_PREFIX)) return null;
  const handle = message.slice(CONTACT_INVITE_PREFIX.length).trim();
  return handle || null;
}

function findContactGroup(
  groups: FamilyGroup[],
  selfDid: string,
  otherDid: string,
): FamilyGroup | undefined {
  return groups.find(
    (group) =>
      isContactChatDescription(group.description) &&
      contactChatPeer(group.description, selfDid) === otherDid,
  );
}

async function peerIsMember(
  session: MemberSession,
  groupDid: string,
  otherDid: string,
): Promise<boolean> {
  const members = await listMembers(session, groupDid);
  return members.some((member) => member.did === otherDid);
}

async function sharesGroup(session: MemberSession, groups: FamilyGroup[], otherDid: string) {
  for (const group of groups) {
    if (isContactChatDescription(group.description)) continue;
    try {
      if (await peerIsMember(session, group.did, otherDid)) return true;
    } catch {
      // Try the next group.
    }
  }
  return false;
}

async function hasIncomingRequest(session: MemberSession, otherDid: string): Promise<boolean> {
  const requests = await listIncomingContactRequests(session);
  return requests.some((request) => request.did === otherDid);
}

async function relationMap(session: MemberSession): Promise<Map<string, ContactRelation>> {
  try {
    const relations = await listContactRelations(session);
    return new Map(relations.map((item) => [item.peerDid, item]));
  } catch {
    return new Map();
  }
}

async function relationWith(session: MemberSession, otherDid: string) {
  const relations = await listContactRelations(session);
  return relations.find((item) => item.peerDid === otherDid);
}

async function openDirectChat(
  session: MemberSession,
  relation: ContactRelation,
  opts?: { allowPending?: boolean },
): Promise<ContactChatResult> {
  const current = await syncDirectRelation(session, relation);
  if (current.status === "removed") return { group: null, blockers: [REMOVED_BLOCKER] };
  if (current.status === "pending") {
    if (!opts?.allowPending) return { group: null, blockers: [PENDING_BLOCKER] };
    const chat = directChatFor(session.did, current);
    try {
      await verifyDirectChat(session, chat);
      return { group: null, direct: chat, blockers: [] };
    } catch {
      return { group: null, blockers: [GROUP_CONNECTING_BLOCKER] };
    }
  }
  const chat = directChatFor(session.did, current);
  await verifyDirectChat(session, chat);
  if (!(await directChatIsOpen(session, current))) {
    return { group: null, blockers: [REMOVED_BLOCKER] };
  }
  return { group: null, direct: chat, blockers: [] };
}

async function incomingFrom(session: MemberSession, otherDid: string) {
  const requests = await listIncomingContactRequests(session);
  return requests.find((request) => request.did === otherDid) ?? null;
}

async function removedBetween(
  session: MemberSession,
  otherDid: string,
  mine?: ContactRelation | null,
): Promise<boolean> {
  if (mine?.status === "removed") return true;
  return peerRemoved(session, otherDid, mine ?? undefined);
}

async function linkSharedGroupContact(
  session: MemberSession,
  otherDid: string,
): Promise<ContactRelation | null> {
  const mine = (await relationWith(session, otherDid)) ?? null;
  if (await removedBetween(session, otherDid, mine)) return mine;
  const incoming = await incomingFrom(session, otherDid);
  if (incoming) {
    await acceptDirectRequest(session, otherDid);
    return (await relationWith(session, otherDid)) ?? null;
  }
  if (mine && isDirectRelation(mine) && mine.status !== "pending") return mine;
  if (mine && isDirectRelation(mine) && mine.status === "pending") {
    return syncDirectRelation(session, mine);
  }
  return sendDirectRequest(session, otherDid, mine ?? undefined);
}

export async function ensureContactChat(
  session: MemberSession,
  otherDid: string,
): Promise<ContactChatResult> {
  if (otherDid === session.did) {
    return {
      group: null,
      blockers: ["You cannot open a contact chat with yourself."],
    };
  }

  try {
    const relation = await relationWith(session, otherDid);
    if (relation?.status === "removed") return { group: null, blockers: [REMOVED_BLOCKER] };

    const groups = await loadMembershipGroups(session);
    const shared = await sharesGroup(session, groups, otherDid);
    if (shared) {
      if (await removedBetween(session, otherDid, relation)) {
        return { group: null, blockers: [REMOVED_BLOCKER] };
      }
      const linked = await linkSharedGroupContact(session, otherDid);
      if (linked && isDirectRelation(linked)) {
        return await openDirectChat(session, linked, { allowPending: true });
      }
      return { group: null, blockers: [GROUP_CONNECTING_BLOCKER] };
    }

    if (relation && isDirectRelation(relation)) return await openDirectChat(session, relation);

    // Earlier contact chats lived in a two-person group. That group proves the two
    // people knew each other, and the chat moves to a one-to-one Space instead.
    const leftover = findContactGroup(groups, session.did, otherDid);
    if (leftover) {
      try {
        if (await peerIsMember(session, leftover.did, otherDid)) {
          if (await hasIncomingRequest(session, otherDid)) {
            return { group: null, blockers: [INCOMING_BLOCKER] };
          }
          const theirs = await peerContactRelation(otherDid, session.did).catch(() => null);
          if (theirs?.status === "removed") return { group: null, blockers: [REMOVED_BLOCKER] };
          await sendDirectRequest(session, otherDid, relation);
          return { group: null, blockers: [PENDING_BLOCKER] };
        }
      } catch {
        // Fall through to the invite requirement.
      }
    }
    if (await hasIncomingRequest(session, otherDid)) {
      return { group: null, blockers: [INCOMING_BLOCKER] };
    }
    return { group: null, blockers: ["Send a contact request to chat with this person."] };
  } catch (error) {
    return {
      group: null,
      blockers: [errorMessage(error, "Could not open this contact chat.")],
    };
  }
}

export async function requestPendingContact(
  session: MemberSession,
  otherDid: string,
): Promise<{ did: string; pending: boolean; blockers: string[] }> {
  if (otherDid === session.did) {
    throw new Error("You cannot add yourself as a contact.");
  }

  let relation = await relationWith(session, otherDid);
  if (relation && isDirectRelation(relation)) {
    relation = await syncDirectRelation(session, relation);
    if (await directChatIsOpen(session, relation)) {
      throw new Error("You are already contacts.");
    }
  }

  const groups = await loadMembershipGroups(session);
  if (await sharesGroup(session, groups, otherDid)) {
    const opened = await ensureContactChat(session, otherDid);
    if (opened.direct) return { did: otherDid, pending: false, blockers: [] };
    throw new Error(opened.blockers[0] || GROUP_CONNECTING_BLOCKER);
  }

  if (await hasIncomingRequest(session, otherDid)) {
    throw new Error(INCOMING_BLOCKER);
  }

  await sendDirectRequest(session, otherDid, relation);
  return { did: otherDid, pending: true, blockers: [PENDING_BLOCKER] };
}

/** Makes every other member of a shared family group a contact, with no invite. */
export async function syncSharedGroupContacts(session: MemberSession): Promise<void> {
  const groups = await loadMembershipGroups(session);
  const peers = new Set<string>();
  for (const group of groups) {
    if (isContactChatDescription(group.description)) continue;
    try {
      const members = await listMembers(session, group.did);
      for (const member of members) {
        if (member.did !== session.did && member.did.startsWith("did:")) peers.add(member.did);
      }
    } catch {
      // A roster that cannot be read is retried on the next load.
    }
  }
  await Promise.allSettled(
    [...peers].map(async (peerDid) => {
      try {
        await linkSharedGroupContact(session, peerDid);
      } catch {
        // One peer should not block the rest of the group.
      }
    }),
  );
}

export async function redeemContactInvites(session: MemberSession): Promise<void> {
  await Promise.allSettled([ensureOwnInbox(session), ensureContactInbox(session)]);
}

async function peerRemoved(session: MemberSession, peerDid: string, mine?: ContactRelation) {
  try {
    const theirs = await peerContactRelation(peerDid, session.did);
    if (theirs?.status !== "removed") return false;
    return !mine || !isDirectRelation(mine) || theirs.createdAt >= mine.createdAt;
  } catch {
    // Keep the listing when the other person's public contact state cannot be read.
    return false;
  }
}

export async function hiddenContactDids(
  session: MemberSession,
  groups: FamilyGroup[],
  peerDids: string[] = [],
): Promise<Set<string>> {
  const hidden = new Set<string>();
  const relations = await relationMap(session);
  for (const relation of relations.values()) {
    if (relation.status === "removed") {
      hidden.add(relation.peerDid);
      continue;
    }
    if (relation.status === "pending") {
      if (!(await sharesGroup(session, groups, relation.peerDid))) {
        hidden.add(relation.peerDid);
      }
    }
  }
  const candidates = new Set(peerDids.filter((did) => did.startsWith("did:")));
  for (const group of groups) {
    const peer = contactChatPeer(group.description, session.did);
    if (!peer) continue;
    candidates.add(peer);
    if (isDirectRelation(relations.get(peer))) continue;
    try {
      if (!(await peerIsMember(session, group.did, peer))) {
        hidden.add(peer);
      }
    } catch {
      // Keep the shared-group listing when the roster cannot be read.
    }
  }
  await Promise.all(
    [...candidates].map(async (peerDid) => {
      if (peerDid === session.did || hidden.has(peerDid)) return;
      if (await peerRemoved(session, peerDid, relations.get(peerDid))) hidden.add(peerDid);
    }),
  );
  return hidden;
}

async function syncRelations(session: MemberSession, relations: ContactRelation[]) {
  return Promise.all(
    relations.map(async (relation) => {
      try {
        return await syncDirectRelation(session, relation);
      } catch {
        return relation;
      }
    }),
  );
}

export async function listContactChatConversations(
  session: MemberSession,
): Promise<Conversation[]> {
  const relations = await syncRelations(session, [...(await relationMap(session)).values()]);
  const byPeer = new Map(relations.map((item) => [item.peerDid, item]));
  const peers = new Set<string>();
  for (const relation of relations) {
    if (isDirectRelation(relation) && relation.status !== "pending") peers.add(relation.peerDid);
  }

  const groups = await loadMembershipGroups(session);
  for (const group of groups) {
    const peer = contactChatPeer(group.description, session.did);
    if (!peer || peers.has(peer)) continue;
    const relation = byPeer.get(peer);
    if (relation?.status === "removed" || isDirectRelation(relation)) continue;
    try {
      if (!(await peerIsMember(session, group.did, peer))) continue;
    } catch {
      continue;
    }
    if (await peerRemoved(session, peer, relation)) continue;
    peers.add(peer);
  }

  return Promise.all(
    [...peers].map(async (peer): Promise<Conversation> => {
      const handle = (await resolveHandleForDid(peer)) || undefined;
      return {
        id: contactChatId(peer),
        kind: "contact",
        name: handle || peer,
        handle,
        did: peer,
      };
    }),
  );
}

/** Open one-to-one chats, for the message inbox. */
export async function listOpenDirectChats(session: MemberSession): Promise<DirectChat[]> {
  const relations = await relationMap(session);
  const groups = await loadMembershipGroups(session).catch(() => []);
  const chats: DirectChat[] = [];
  for (const relation of relations.values()) {
    if (!isDirectRelation(relation)) continue;
    if (relation.status !== "pending") {
      chats.push(directChatFor(session.did, relation));
      continue;
    }
    if (await sharesGroup(session, groups, relation.peerDid)) {
      chats.push(directChatFor(session.did, relation));
    }
  }
  return chats;
}

export async function syncAcceptedContactNotices(
  session: MemberSession,
): Promise<ContactRelation[]> {
  let relations: ContactRelation[] = [];
  try {
    relations = await listContactRelations(session);
  } catch {
    return [];
  }
  relations = await syncRelations(session, relations);
  const accepted: ContactRelation[] = [];
  let groups: FamilyGroup[] | null = null;
  for (const relation of relations) {
    if (relation.status === "accepted") {
      accepted.push(relation);
      continue;
    }
    if (relation.status !== "pending" || relation.direct) continue;
    groups ??= await loadMembershipGroups(session);
    const group =
      groups.find((item) => item.did === relation.groupDid) ||
      findContactGroup(groups, session.did, relation.peerDid);
    if (!group) continue;
    try {
      if (!(await peerIsMember(session, group.did, relation.peerDid))) continue;
    } catch {
      continue;
    }
    const next: ContactRelation = {
      ...relation,
      groupDid: group.did,
      status: "accepted",
      createdAt: new Date().toISOString(),
    };
    try {
      await saveContactRelation(session, next);
    } catch {
      // Keep showing the notice even if the follow-up write fails.
    }
    accepted.push(next);
  }
  return accepted;
}

export async function removeContactForBoth(
  session: MemberSession,
  otherDid: string,
): Promise<void> {
  if (!otherDid.startsWith("did:") || otherDid === session.did) {
    throw new Error("Choose a contact to remove.");
  }
  const relation = await relationWith(session, otherDid);
  await removeDirectContact(session, relation, otherDid);

  const group = findContactGroup(await loadMembershipGroups(session), session.did, otherDid);
  if (group) {
    let peerPresent = false;
    try {
      peerPresent = await peerIsMember(session, group.did, otherDid);
    } catch {
      peerPresent = false;
    }
    if (peerPresent) {
      try {
        await ejectGroupMember(session, group.did, otherDid);
      } catch {
        // A non-admin cannot eject; leaving still ends the two-person chat.
      }
    }
    if (group.viewerIsAdmin) {
      try {
        await deleteFamilyGroup(session, group.did);
      } catch (error) {
        try {
          await leaveGroup(session, group.did);
        } catch {
          throw new Error(
            errorMessage(error, "Could not remove that contact for both people."),
          );
        }
      }
    } else {
      try {
        await leaveGroup(session, group.did);
      } catch (error) {
        throw new Error(
          errorMessage(error, "Could not leave that contact chat."),
        );
      }
    }
  }
  const peerHandle = (await resolveHandleForDid(otherDid)) || otherDid;
  await saveContactRelation(session, {
    peerDid: otherDid,
    peerHandle,
    groupDid: group?.did,
    status: "removed",
    createdAt: new Date().toISOString(),
  });
}
