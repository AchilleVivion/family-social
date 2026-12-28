import { createHash } from "node:crypto";
import { resolveDidForHandle } from "@/lib/atproto/identity";
import { normalizeHandleOrDid } from "@/lib/atproto/handle";
import type { MemberSession } from "@/lib/atproto/session";
import {
  createMemberSpaceRecord,
  declineInvite,
  deleteMemberSpaceRecord,
  ejectGroupMember,
  ensureGroupSpaces,
  inviteToGroup,
  leaveGroup,
  listActorInvites,
  listMembers,
  loadFamilyGroup,
  loadMembershipGroups,
  putMemberSpaceRecord,
  requestJoinGroup,
  requireMembership,
} from "./groups";
import { resolveHostHandle } from "./host";
import {
  ADMIN_ROLE,
  MOMENTS_COMMENT_COLLECTION,
  MOMENTS_REACTION_COLLECTION,
  isContactChatDescription,
} from "./lexicons";
import {
  CONTACT_INVITE_PREFIX,
  inviterFromContactInvite,
  requestPendingContact,
  syncSharedGroupContacts,
} from "./contacts";
import { saveContactRelation } from "./contact-state";
import { listIncomingContactRequests } from "./direct-contacts";
import type { ContactRequest, FamilyInvite, GroupMember } from "./types";

const FAMILY_INVITE_MESSAGE = "FamilySocial group invite";

export function reactionRecordKey(subject: string, authorDid: string): string {
  return createHash("sha256")
    .update(`${authorDid}\n${subject}`)
    .digest("hex")
    .slice(0, 24);
}

export function isSingleEmoji(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.length > 16) return false;
  const segments = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed)];
  return segments.length === 1;
}

async function readyFamileoGroup(session: MemberSession, groupDid: string) {
  await requireMembership(session, groupDid);
  const groups = await loadMembershipGroups(session);
  const group = groups.find((item) => item.did === groupDid);
  if (group?.kind !== "famileo") {
    throw new Error("That Moments group is not in your membership list.");
  }
  const ensured = await ensureGroupSpaces(session, group);
  if (!ensured.group?.momentsSpace) {
    throw new Error(
      ensured.blockers[0] || "This group has no moments Space.",
    );
  }
  return ensured.group;
}

export async function listGroupMembersForViewer(
  session: MemberSession,
  groupDid: string,
): Promise<{
  members: GroupMember[];
  viewerCanInvite: boolean;
  viewerIsAdmin: boolean;
  viewerDid: string;
}> {
  await requireMembership(session, groupDid);
  const groups = await loadMembershipGroups(session);
  const group = groups.find((item) => item.did === groupDid);
  if (!group) {
    throw new Error("You are not a member of that group.");
  }
  const members = await listMembers(session, groupDid);
  return {
    viewerCanInvite: Boolean(group.viewerCanInvite || group.viewerIsAdmin),
    viewerIsAdmin: Boolean(group.viewerIsAdmin),
    viewerDid: session.did,
    members: members.map((member) => ({
      did: member.did,
      handle: member.handle || member.did,
      isAdmin: member.roles.includes(ADMIN_ROLE),
    })),
  };
}

export async function removeMemberFromGroup(
  session: MemberSession,
  groupDid: string,
  memberDid: string,
): Promise<void> {
  await requireMembership(session, groupDid);
  const group = await loadFamilyGroup(session, {
    did: groupDid,
    handle: groupDid,
  });
  if (!group.viewerIsAdmin) {
    throw new Error("Only a group administrator can remove members.");
  }
  if (memberDid === session.did) {
    throw new Error("You cannot remove yourself from this group.");
  }
  const members = await listMembers(session, groupDid);
  if (!members.some((member) => member.did === memberDid)) {
    throw new Error("That person is not a member of this group.");
  }
  try {
    await ejectGroupMember(session, groupDid, memberDid);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The group host refused the removal.";
    throw new Error(`The group host could not remove that member. ${detail}`);
  }
}

async function resolveInviteeDid(handleOrDid: string): Promise<string> {
  const normalized = normalizeHandleOrDid(handleOrDid);
  if (!normalized) {
    throw new Error("Enter a valid Bluesky handle.");
  }
  if (normalized.startsWith("did:")) return normalized;
  const publicDid = await resolveDidForHandle(normalized);
  if (publicDid) return publicDid;
  const hostDid = await resolveHostHandle(normalized);
  if (hostDid) return hostDid;
  throw new Error("Could not find an Atmosphere account for that handle.");
}

export async function inviteMemberToGroup(
  session: MemberSession,
  groupDid: string,
  invitee: string,
): Promise<void> {
  await requireMembership(session, groupDid);
  const group = await loadFamilyGroup(session, {
    did: groupDid,
    handle: groupDid,
  });
  if (!group.viewerCanInvite && !group.viewerIsAdmin) {
    throw new Error("Only a group administrator can invite members.");
  }
  const inviteeDid = await resolveInviteeDid(invitee);
  if (inviteeDid === session.did) {
    throw new Error("You are already in this group.");
  }
  const members = await listMembers(session, groupDid);
  if (members.some((member) => member.did === inviteeDid)) {
    throw new Error("That person is already a member of this group.");
  }
  await inviteToGroup(session, groupDid, inviteeDid, FAMILY_INVITE_MESSAGE);
}

export async function listPendingInvites(
  session: MemberSession,
): Promise<FamilyInvite[]> {
  const invites = await listActorInvites(session);
  return invites
    .filter((invite) => {
      const label = invite.handle.split(".")[0] ?? "";
      return !label.startsWith("dm-");
    })
    .map((invite) => ({
      groupDid: invite.did,
      handle: invite.handle,
      name: invite.name,
      message: invite.message,
      createdAt: invite.createdAt,
    }));
}

async function sharedGroupPeerDids(session: MemberSession): Promise<Set<string>> {
  const peers = new Set<string>();
  let groups;
  try {
    groups = await loadMembershipGroups(session);
  } catch {
    return peers;
  }
  for (const group of groups) {
    if (isContactChatDescription(group.description)) continue;
    try {
      const members = await listMembers(session, group.did);
      for (const member of members) {
        if (member.did !== session.did && member.did.startsWith("did:")) peers.add(member.did);
      }
    } catch {
      // A roster that cannot be read still shows the request.
    }
  }
  return peers;
}

export async function listContactRequests(
  session: MemberSession,
): Promise<ContactRequest[]> {
  const [invites, incoming, groupPeers] = await Promise.all([
    listActorInvites(session),
    listIncomingContactRequests(session),
    sharedGroupPeerDids(session),
  ]);
  const direct: ContactRequest[] = incoming
    .filter((request) => !groupPeers.has(request.did))
    .map((request) => ({
      groupDid: "",
      did: request.did,
      space: request.space,
      handle: request.handle,
      name: request.handle,
      message: `${CONTACT_INVITE_PREFIX}${request.handle}`,
      createdAt: request.createdAt,
    }));
  const legacy = invites
    .filter((invite) => {
      const label = invite.handle.split(".")[0] ?? "";
      return label.startsWith("dm-");
    })
    .map((invite) => ({
      groupDid: invite.did,
      handle: invite.handle,
      name: inviterFromContactInvite(invite.message) || invite.name,
      message: invite.message,
      createdAt: invite.createdAt,
    }));
  return [...direct, ...legacy];
}

export async function requestContactByHandle(
  session: MemberSession,
  handleOrDid: string,
): Promise<{ did: string; pending: boolean; blockers: string[] }> {
  const inviteeDid = await resolveInviteeDid(handleOrDid);
  if (inviteeDid === session.did) {
    throw new Error("You cannot add yourself as a contact.");
  }
  return requestPendingContact(session, inviteeDid);
}

export async function acceptGroupInvite(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  const invites = await listActorInvites(session);
  const invite = invites.find((item) => item.did === groupDid);
  if (!invite) {
    throw new Error("That invite is no longer waiting.");
  }
  const result = await requestJoinGroup(session, groupDid);
  if (result.status !== "admitted") {
    throw new Error("The group host did not admit that invite yet.");
  }
  const label = invite.handle.split(".")[0] ?? "";
  if (!label.startsWith("dm-")) {
    await syncSharedGroupContacts(session).catch(() => undefined);
    return;
  }
  try {
    const group = await loadFamilyGroup(session, {
      did: groupDid,
      handle: invite.handle,
    });
    if (!isContactChatDescription(group.description)) return;
    const members = await listMembers(session, groupDid);
    const peer = members.find((member) => member.did !== session.did);
    if (!peer) return;
    await saveContactRelation(session, {
      peerDid: peer.did,
      peerHandle: peer.handle,
      groupDid,
      status: "accepted",
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Membership is enough for the two people to become contacts.
  }
}

export async function declineGroupInvite(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  const invites = await listActorInvites(session);
  if (!invites.some((invite) => invite.did === groupDid)) {
    throw new Error("That invite is no longer waiting.");
  }
  try {
    await declineInvite(session, groupDid);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The group host refused the decline.";
    throw new Error(`Could not decline that invite. ${detail}`);
  }
}

export async function leaveGroupAsMember(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  await requireMembership(session, groupDid);
  const group = await loadFamilyGroup(session, {
    did: groupDid,
    handle: groupDid,
  });
  if (isContactChatDescription(group.description)) {
    throw new Error("Remove the contact instead of leaving this chat.");
  }
  if (group.viewerIsAdmin) {
    throw new Error("A group administrator removes the group instead of leaving.");
  }
  try {
    await leaveGroup(session, groupDid);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The group host refused the leave.";
    throw new Error(`Could not leave that group. ${detail}`);
  }
}

export async function commentOnMoment(
  session: MemberSession,
  groupDid: string,
  momentId: string,
  text: string,
): Promise<void> {
  const caption = text.trim();
  if (!caption) throw new Error("Write a comment.");
  if (caption.length > 300) throw new Error("Comments can be 300 characters.");
  const group = await readyFamileoGroup(session, groupDid);
  await createMemberSpaceRecord(
    session,
    group.momentsSpace as string,
    MOMENTS_COMMENT_COLLECTION,
    {
      text: caption,
      subject: momentId,
      createdAt: new Date().toISOString(),
    },
  );
}

export async function reactToMoment(
  session: MemberSession,
  groupDid: string,
  momentId: string,
  emoji: string,
): Promise<void> {
  if (!isSingleEmoji(emoji)) {
    throw new Error("Choose one emoji.");
  }
  const group = await readyFamileoGroup(session, groupDid);
  const space = group.momentsSpace as string;
  const rkey = reactionRecordKey(momentId, session.did);
  await putMemberSpaceRecord(session, space, MOMENTS_REACTION_COLLECTION, rkey, {
    subject: momentId,
    emoji: emoji.trim(),
    createdAt: new Date().toISOString(),
  });
}

export async function clearMomentReaction(
  session: MemberSession,
  groupDid: string,
  momentId: string,
): Promise<void> {
  const group = await readyFamileoGroup(session, groupDid);
  await deleteMemberSpaceRecord(
    session,
    group.momentsSpace as string,
    MOMENTS_REACTION_COLLECTION,
    reactionRecordKey(momentId, session.did),
  );
}
