import { createHash } from "node:crypto";
import type { MemberSession } from "@/lib/atproto/session";
import { resolveHandleForDid } from "@/lib/atproto/identity";

import { HostError, hostProcedure, requireGroupHostUrl, resolveHostHandle } from "./host";
import {
  contactChatDescription,
  contactChatId,
  contactChatPeer,
  isContactChatDescription,
  sortedDidPair,
} from "./lexicons";
import {
  deleteFamilyGroup,
  ejectGroupMember,
  ensureGroupSpaces,
  ensureOwnInbox,
  inviteToGroup,
  leaveGroup,
  listMembers,
  loadFamilyGroup,
  loadMembershipGroups,
} from "./groups";
import {
  listContactRelations,
  saveContactRelation,
  type ContactRelation,
} from "./contact-state";
import type { Conversation, FamilyGroup } from "./types";

export type ContactChatResult = {
  group: FamilyGroup | null;
  blockers: string[];
};

export const CONTACT_INVITE_PREFIX = "FamilySocial contact request from ";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function contactChatLabel(didA: string, didB: string): string {
  const [left, right] = sortedDidPair(didA, didB);
  const pair = `${left}\n${right}`;
  const digest = createHash("sha256").update(pair).digest("hex").slice(0, 16);
  return `dm-${digest}`;
}

export function contactChatHandle(didA: string, didB: string, hostUrl: string): string {
  return `${contactChatLabel(didA, didB)}.${new URL(hostUrl).host}`;
}

export function contactInviteMessage(handle: string): string {
  return `${CONTACT_INVITE_PREFIX}${handle}`.slice(0, 200);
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

async function membershipContact(
  session: MemberSession,
  otherDid: string,
): Promise<FamilyGroup | undefined> {
  const groups = await loadMembershipGroups(session);
  return findContactGroup(groups, session.did, otherDid);
}

async function peerIsMember(
  session: MemberSession,
  groupDid: string,
  otherDid: string,
): Promise<boolean> {
  const members = await listMembers(session, groupDid);
  return members.some((member) => member.did === otherDid);
}

async function finishContactGroup(
  session: MemberSession,
  group: FamilyGroup,
  otherDid: string,
): Promise<ContactChatResult> {
  const blockers: string[] = [];
  let peerPresent = false;
  try {
    peerPresent = await peerIsMember(session, group.did, otherDid);
  } catch (error) {
    return {
      group: null,
      blockers: [
        errorMessage(error, "Could not read who is in this contact chat."),
      ],
    };
  }
  if (!peerPresent) {
    try {
      await inviteToGroup(
        session,
        group.did,
        otherDid,
        contactInviteMessage(session.handle),
      );
      blockers.push(
        "The other person is not in this chat yet. They need to accept the contact request from Notifications.",
      );
    } catch (error) {
      blockers.push(
        errorMessage(
          error,
          "Could not invite the other person into this contact chat.",
        ),
      );
    }
    return { group: null, blockers };
  }

  const ensured = await ensureGroupSpaces(session, group);
  blockers.push(...ensured.blockers);
  return { group: ensured.group, blockers };
}

async function createContactGroup(
  session: MemberSession,
  otherDid: string,
): Promise<FamilyGroup> {
  const hostUrl = requireGroupHostUrl();
  const handle = contactChatHandle(session.did, otherDid, hostUrl);
  const otherHandle = (await resolveHandleForDid(otherDid)) || otherDid;
  const displayName = `Chat with ${otherHandle}`.slice(0, 64);
  const created = await hostProcedure<{ did: string }>(
    session,
    "org.atgrp.internal.createGroup",
    {
      handle,
      displayName,
      description: contactChatDescription(session.did, otherDid),
      joinPolicy: "invite",
      metaPublicRead: false,
    },
  );

  return loadFamilyGroup(session, {
    did: created.did,
    handle,
    displayName,
  });
}

const NOT_A_MEMBER_BLOCKER =
  "This contact chat already exists, but you are not a member yet. Accept the contact request from Notifications.";

async function joinKnownContact(
  session: MemberSession,
  otherDid: string,
): Promise<ContactChatResult> {
  const joined = await membershipContact(session, otherDid);
  if (!joined) {
    return { group: null, blockers: [NOT_A_MEMBER_BLOCKER] };
  }
  return finishContactGroup(session, joined, otherDid);
}

async function createOrRecoverContact(
  session: MemberSession,
  otherDid: string,
  handle: string,
): Promise<ContactChatResult> {
  try {
    const created = await createContactGroup(session, otherDid);
    return finishContactGroup(session, created, otherDid);
  } catch (error) {
    if (error instanceof HostError && error.code === "HandleTaken") {
      const takenDid = await resolveHostHandle(handle);
      if (takenDid) return joinKnownContact(session, otherDid);
    }
    if (error instanceof HostError && error.code === "NotAllowed") {
      return {
        group: null,
        blockers: [
          "Starting a contact chat needs a founder account or a redeemed invite code on the group host.",
        ],
      };
    }
    return {
      group: null,
      blockers: [
        errorMessage(error, "Could not open a messenger Space for this contact."),
      ],
    };
  }
}

async function relationMap(session: MemberSession): Promise<Map<string, ContactRelation>> {
  try {
    const relations = await listContactRelations(session);
    return new Map(relations.map((item) => [item.peerDid, item]));
  } catch {
    return new Map();
  }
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
    await ensureOwnInbox(session);
  } catch {
    // Invites can still be listed from the host if the inbox already exists.
  }

  const relations = await relationMap(session);
  if (relations.get(otherDid)?.status === "removed") {
    return {
      group: null,
      blockers: ["This contact was removed. Send a new contact request to chat again."],
    };
  }

  const existing = await membershipContact(session, otherDid);
  if (existing) return finishContactGroup(session, existing, otherDid);

  const handle = contactChatHandle(session.did, otherDid, requireGroupHostUrl());
  const knownDid = await resolveHostHandle(handle);
  if (knownDid) return joinKnownContact(session, otherDid);
  return createOrRecoverContact(session, otherDid, handle);
}

export async function requestPendingContact(
  session: MemberSession,
  otherDid: string,
): Promise<{ did: string; pending: boolean; blockers: string[] }> {
  if (otherDid === session.did) {
    throw new Error("You cannot add yourself as a contact.");
  }

  try {
    await ensureOwnInbox(session);
  } catch {
    // Listing host invites does not require a successful inbox create.
  }

  const existing = await membershipContact(session, otherDid);
  if (existing) {
    try {
      if (await peerIsMember(session, existing.did, otherDid)) {
        throw new Error("You are already contacts.");
      }
    } catch (error) {
      if (error instanceof Error && /already contacts/.test(error.message)) throw error;
    }
  }

  const opened = existing
    ? await finishContactGroup(session, existing, otherDid)
    : await (async () => {
        const handle = contactChatHandle(session.did, otherDid, requireGroupHostUrl());
        const knownDid = await resolveHostHandle(handle);
        if (knownDid) return joinKnownContact(session, otherDid);
        return createOrRecoverContact(session, otherDid, handle);
      })();

  if (opened.group) {
    return { did: otherDid, pending: false, blockers: opened.blockers };
  }

  const peerHandle = (await resolveHandleForDid(otherDid)) || otherDid;
  const groupDid =
    (await membershipContact(session, otherDid))?.did ||
    (await resolveHostHandle(
      contactChatHandle(session.did, otherDid, requireGroupHostUrl()),
    )) ||
    undefined;
  await saveContactRelation(session, {
    peerDid: otherDid,
    peerHandle,
    groupDid,
    status: "pending",
    createdAt: new Date().toISOString(),
  });
  return { did: otherDid, pending: true, blockers: opened.blockers };
}

export async function redeemContactInvites(session: MemberSession): Promise<void> {
  try {
    await ensureOwnInbox(session);
  } catch {
    // Listing host invites does not require a successful inbox create.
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
    if (relation.status === "removed" || relation.status === "pending") {
      hidden.add(relation.peerDid);
    }
  }
  const candidates = new Set(peerDids.filter((did) => did.startsWith("did:")));
  for (const group of groups) {
    const peer = contactChatPeer(group.description, session.did);
    if (!peer) continue;
    candidates.add(peer);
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
      try {
        const theirs = await listContactRelations(session, peerDid);
        if (
          theirs.some(
            (item) => item.peerDid === session.did && item.status === "removed",
          )
        ) {
          hidden.add(peerDid);
        }
      } catch {
        // Keep the listing when the other person's public contact state cannot be read.
      }
    }),
  );
  return hidden;
}

export async function listContactChatConversations(
  session: MemberSession,
): Promise<Conversation[]> {
  const groups = await loadMembershipGroups(session);
  const relations = await relationMap(session);
  const conversations: Conversation[] = [];
  for (const group of groups) {
    const peer = contactChatPeer(group.description, session.did);
    if (!peer) continue;
    if (relations.get(peer)?.status === "removed") continue;
    try {
      if (!(await peerIsMember(session, group.did, peer))) continue;
    } catch {
      continue;
    }
    const handle = (await resolveHandleForDid(peer)) || undefined;
    conversations.push({
      id: contactChatId(peer),
      kind: "contact",
      name: handle || peer,
      handle,
      did: peer,
    });
  }
  return conversations;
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
  const groups = await loadMembershipGroups(session);
  const accepted: ContactRelation[] = [];
  for (const relation of relations) {
    if (relation.status === "accepted") {
      accepted.push(relation);
      continue;
    }
    if (relation.status !== "pending") continue;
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
  const group = await membershipContact(session, otherDid);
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
