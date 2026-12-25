import type { MemberSession } from "@/lib/atproto/session";
import { requireGroupHostUrl } from "./host";
import { getActorSelf, loadMembershipGroups } from "./groups";
import { conversationsFromGroups, listContacts, listFamilyMembersAsContacts } from "./chat";
import type { FamilyBootstrap } from "./types";

export async function loadBootstrap(session: MemberSession): Promise<FamilyBootstrap> {
  const blockers: string[] = [];
  requireGroupHostUrl();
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
  const conversations = [
    ...conversationsFromGroups(groups),
    ...memberContacts,
    ...contacts.conversations.filter(
      (contact) => !memberContacts.some((member) => member.did === contact.did),
    ),
  ];

  return {
    groups,
    conversations,
    canCreateGroup,
    inviteCodeRequired,
    blockers: [...blockers, ...contacts.blockers],
  };
}