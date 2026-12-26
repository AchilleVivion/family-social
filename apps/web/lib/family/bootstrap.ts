import type { MemberSession } from "@/lib/atproto/session";
import { requireGroupHostUrl } from "./host";
import { getActorSelf, loadMembershipGroups } from "./groups";
import {
  conversationsFromGroups,
  listContacts,
  listFamilyMembersAsContacts,
} from "./chat";
import { listContactChatConversations, redeemContactInvites } from "./contacts";
import { listPendingInvites } from "./interactions";
import type { Conversation, FamilyBootstrap, FamilyInvite } from "./types";

function uniqueContacts(conversations: Conversation[]): Conversation[] {
  const seen = new Set<string>();
  const unique: Conversation[] = [];
  for (const conversation of conversations) {
    if (conversation.kind !== "contact" || !conversation.did) {
      unique.push(conversation);
      continue;
    }
    if (seen.has(conversation.did)) continue;
    seen.add(conversation.did);
    unique.push(conversation);
  }
  return unique;
}

export async function loadBootstrap(session: MemberSession): Promise<FamilyBootstrap> {
  const blockers: string[] = [];
  requireGroupHostUrl();
  await redeemContactInvites(session);
  const groups = await loadMembershipGroups(session);
  let canCreateGroup = false;
  let inviteCodeRequired = true;
  try {
    const actor = await getActorSelf(session);
    canCreateGroup = Boolean(actor.canCreateGroup);
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Could not read whether this account may create groups: ${error.message}`
        : "Could not read whether this account may create groups.",
    );
  }
  try {
    const described = await fetch(
      `${requireGroupHostUrl()}/xrpc/com.atproto.server.describeServer`,
    );
    const data = (await described.json()) as { inviteCodeRequired?: boolean };
    inviteCodeRequired = Boolean(data.inviteCodeRequired);
  } catch {
    inviteCodeRequired = true;
  }

  const contacts = await listContacts(session);
  const memberContacts = await listFamilyMembersAsContacts(session, groups);
  const chatContacts = await listContactChatConversations(session);
  const conversations = uniqueContacts([
    ...conversationsFromGroups(groups),
    ...memberContacts,
    ...chatContacts,
    ...contacts.conversations,
  ]);

  let invites: FamilyInvite[] = [];
  try {
    invites = await listPendingInvites(session);
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Could not read group invites: ${error.message}`
        : "Could not read group invites.",
    );
  }

  return {
    groups,
    conversations,
    invites,
    canCreateGroup,
    inviteCodeRequired,
    blockers: [...blockers, ...contacts.blockers],
  };
}
