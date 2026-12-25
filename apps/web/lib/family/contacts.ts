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
  ensureGroupSpaces,
  ensureOwnInbox,
  inviteToGroup,
  listActorInvites,
  listMembers,
  loadFamilyGroup,
  loadMembershipGroups,
  requestJoinGroup,
} from "./groups";
import type { Conversation, FamilyGroup } from "./types";

export type ContactChatResult = {
  group: FamilyGroup | null;
  blockers: string[];
};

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

async function tryJoin(session: MemberSession, groupDid: string): Promise<boolean> {
  try {
    const result = await requestJoinGroup(session, groupDid);
    return result.status === "admitted";
  } catch {
    return false;
  }
}

async function finishContactGroup(
  session: MemberSession,
  group: FamilyGroup,
  otherDid: string,
): Promise<ContactChatResult> {
  const blockers: string[] = [];
  try {
    const members = await listMembers(session, group.did);
    if (!members.some((member) => member.did === otherDid)) {
      try {
        await inviteToGroup(session, group.did, otherDid);
        blockers.push(
          "The other person is not in this chat yet. They need to sign in to FamilySocial so the invite can be accepted.",
        );
      } catch (error) {
        blockers.push(
          errorMessage(
            error,
            "Could not invite the other person into this contact chat.",
          ),
        );
      }
    }
  } catch (error) {
    blockers.push(
      errorMessage(error, "Could not read who is in this contact chat."),
    );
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
  const body = {
    handle,
    displayName,
    description: contactChatDescription(session.did, otherDid),
    joinPolicy: "invite",
    metaPublicRead: false,
  };

  let created: { did: string };
  try {
    created = await hostProcedure<{ did: string }>(
      session,
      "org.atgrp.internal.createGroup",
      { ...body, stewards: [{ did: otherDid }] },
    );
  } catch (error) {
    if (error instanceof HostError && error.code === "HandleTaken") throw error;
    if (error instanceof HostError && error.code === "NotAllowed") throw error;
    created = await hostProcedure<{ did: string }>(
      session,
      "org.atgrp.internal.createGroup",
      body,
    );
  }

  return loadFamilyGroup(session, {
    did: created.did,
    handle,
    displayName,
  });
}

const NOT_A_MEMBER_BLOCKER =
  "This contact chat already exists, but you are not a member yet. The other person needs to invite you, then sign in here so the invite can be accepted.";

async function joinKnownContact(
  session: MemberSession,
  otherDid: string,
  groupDid: string,
): Promise<ContactChatResult> {
  await tryJoin(session, groupDid);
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
      if (takenDid) return joinKnownContact(session, otherDid, takenDid);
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

  const existing = await membershipContact(session, otherDid);
  if (existing) return finishContactGroup(session, existing, otherDid);

  const handle = contactChatHandle(session.did, otherDid, requireGroupHostUrl());
  const knownDid = await resolveHostHandle(handle);
  if (knownDid) return joinKnownContact(session, otherDid, knownDid);
  return createOrRecoverContact(session, otherDid, handle);
}

export async function redeemContactInvites(session: MemberSession): Promise<void> {
  try {
    await ensureOwnInbox(session);
  } catch {
    // Listing host invites does not require a successful inbox create.
  }
  try {
    const invites = await listActorInvites(session);
    for (const invite of invites) {
      const label = invite.handle.split(".")[0] ?? "";
      if (!label.startsWith("dm-")) continue;
      try {
        await requestJoinGroup(session, invite.did);
      } catch {
        // A stale invite stays pending until the other person invites again.
      }
    }
  } catch {
    // Bootstrap still works when invites cannot be listed.
  }
}

export async function listContactChatConversations(
  session: MemberSession,
): Promise<Conversation[]> {
  const groups = await loadMembershipGroups(session);
  const conversations: Conversation[] = [];
  for (const group of groups) {
    const peer = contactChatPeer(group.description, session.did);
    if (!peer) continue;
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
