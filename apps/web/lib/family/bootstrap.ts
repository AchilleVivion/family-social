import type { MemberSession } from "@/lib/atproto/session";
import { requireGroupHostUrl } from "./host";
import { getActorSelf, loadMembershipGroups } from "./groups";
import {
  conversationsFromGroups,
  listFamilyMembersAsContacts,
} from "./chat";
import {
  hiddenContactDids,
  listContactChatConversations,
  redeemContactInvites,
  syncSharedGroupContacts,
} from "./contacts";
import { loadMessengerInbox } from "./inbox";
import { listContactRequests, listPendingInvites } from "./interactions";
import { applyConversationPrefs, listConversationPrefs } from "./prefs";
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

function sortByLastMessage(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((left, right) => {
    const leftAt = left.lastMessageAt ?? "";
    const rightAt = right.lastMessageAt ?? "";
    if (leftAt === rightAt) return left.name.localeCompare(right.name);
    if (!leftAt) return 1;
    if (!rightAt) return -1;
    return rightAt.localeCompare(leftAt);
  });
}

export async function loadBootstrap(session: MemberSession): Promise<FamilyBootstrap> {
  const blockers: string[] = [];
  requireGroupHostUrl();
  await redeemContactInvites(session);
  try {
    await syncSharedGroupContacts(session);
  } catch {
    // Bootstrap still lists group members if a contact link is retried later.
  }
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

  const memberContacts = await listFamilyMembersAsContacts(session, groups);
  const chatContacts = await listContactChatConversations(session);
  let hidden = new Set<string>();
  try {
    hidden = await hiddenContactDids(
      session,
      groups,
      [...memberContacts, ...chatContacts]
        .map((item) => item.did)
        .filter((did): did is string => Boolean(did)),
    );
  } catch {
    hidden = new Set();
  }
  let conversations = uniqueContacts([
    ...conversationsFromGroups(groups),
    ...memberContacts.filter((item) => !item.did || !hidden.has(item.did)),
    ...chatContacts,
  ]);

  try {
    const prefs = await listConversationPrefs(session);
    conversations = applyConversationPrefs(conversations, prefs);
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Could not read conversation names: ${error.message}`
        : "Could not read conversation names.",
    );
  }

  try {
    const inbox = await loadMessengerInbox(session);
    const lastByChat = new Map(inbox.items.map((item) => [item.chatId, item.createdAt]));
    conversations = conversations.map((conversation) => ({
      ...conversation,
      lastMessageAt: lastByChat.get(conversation.id),
    }));
    blockers.push(...inbox.blockers);
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Could not read recent messages: ${error.message}`
        : "Could not read recent messages.",
    );
  }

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

  let contactRequests: FamilyBootstrap["contactRequests"] = [];
  try {
    contactRequests = await listContactRequests(session);
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Could not read contact requests: ${error.message}`
        : "Could not read contact requests.",
    );
  }

  return {
    groups,
    conversations: sortByLastMessage(conversations),
    invites,
    contactRequests,
    canCreateGroup,
    inviteCodeRequired,
    blockers,
  };
}
