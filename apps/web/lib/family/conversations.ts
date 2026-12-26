import type { MemberSession } from "@/lib/atproto/session";
import { isContactChatDescription, parseChatId } from "./lexicons";
import {
  deleteFamilyGroup,
  loadFamilyGroup,
  loadMembershipGroups,
  requireMembership,
  updateGroupAbout,
} from "./groups";
import { saveConversationPref } from "./prefs";
import type { ConversationPref } from "./types";

const ICON_PATTERN = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}))*$/u;

export function isConversationIcon(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 16) return false;
  return ICON_PATTERN.test(trimmed) || /^[\p{Emoji}]$/u.test(trimmed);
}

async function groupForChat(session: MemberSession, chatId: string) {
  const parsed = parseChatId(chatId);
  if (!parsed || parsed.kind !== "group") return null;
  await requireMembership(session, parsed.did);
  const groups = await loadMembershipGroups(session);
  return groups.find((group) => group.did === parsed.did) ?? null;
}

export async function updateConversationAppearance(
  session: MemberSession,
  input: {
    chatId: string;
    name: string;
    icon?: string;
    avatar?: { bytes: Buffer; mimeType: string } | null;
  },
): Promise<ConversationPref> {
  const name = input.name.trim();
  if (!name) throw new Error("Enter a conversation name.");
  if (name.length > 64) throw new Error("Conversation names can be 64 characters.");
  const icon = input.icon?.trim() ?? "";
  if (icon && !isConversationIcon(icon)) {
    throw new Error("Choose one emoji for the conversation icon.");
  }

  const group = await groupForChat(session, input.chatId);
  if (group && !isContactChatDescription(group.description) && group.viewerIsAdmin) {
    await updateGroupAbout(session, group.did, {
      displayName: name,
      avatar: input.avatar,
    });
  }

  const pref = { chatId: input.chatId, name, icon: icon || undefined };
  await saveConversationPref(session, pref);
  return pref;
}

export async function removeGroupAsAdmin(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  await requireMembership(session, groupDid);
  const group = await loadFamilyGroup(session, { did: groupDid, handle: groupDid });
  if (isContactChatDescription(group.description)) {
    throw new Error("Contact chats cannot be removed as groups.");
  }
  if (!group.viewerIsAdmin) {
    throw new Error("Only a group administrator can remove this group.");
  }
  try {
    await deleteFamilyGroup(session, groupDid);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The group host refused the removal.";
    throw new Error(`The group host could not remove that group. ${detail}`);
  }
}
