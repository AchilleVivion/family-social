export const MOMENTS_SPACE_TYPE = "social.grain.group.pool";
export const MOMENTS_SPACE_KEY = "self";
export const MOMENTS_PHOTO_COLLECTION = "social.grain.photo";
export const MOMENTS_POST_COLLECTION = "app.bsky.feed.post";
export const MOMENTS_COMMENT_COLLECTION = "social.grain.comment";
/** Grain pool has comments and favourites, but no emoji reaction record. */
export const MOMENTS_REACTION_COLLECTION = "social.familysocial.moment.reaction";

export const MESSENGER_SPACE_TYPE = "social.kinspaces.community";
export const MESSENGER_SPACE_KEY = "chat";
export const MESSENGER_MESSAGE_COLLECTION = "social.kinspaces.chat.message";
export const GRAIN_CHAT_MESSAGE_COLLECTION = "social.grain.chat.message";

export const MESSENGER_ONLY_MARKER = "FamilySocial messenger-only group";
export const CONTACT_CHAT_MARKER = "FamilySocial contact chat";
export const INBOX_SPACE_TYPE = "org.atgrp.inbox";
export const INBOX_SPACE_KEY = "self";
export const INVITE_COLLECTION = "org.atgrp.invite";
export const META_SPACE_TYPE = "org.atgrp.meta";
export const META_SPACE_KEY = "self";
export const ABOUT_COLLECTION = "org.atgrp.about";
export const MEMBERS_SPACE_TYPE = "org.atgrp.members";
export const MEMBERS_SPACE_KEY = "self";
export const MEMBERSHIP_COLLECTION = "org.atgrp.membership";
export const CONVERSATION_PREF_COLLECTION = "social.familysocial.conversation.pref";
export const READ_STATE_COLLECTION = "social.familysocial.read.state";
export const PUSH_SUBSCRIPTION_COLLECTION = "social.familysocial.push.subscription";
export const CONTACT_STATE_COLLECTION = "social.familysocial.contact.state";
/** One-to-one contact chat Space, owned by the person who sent the request. */
export const CONTACT_SPACE_TYPE = "social.familysocial.contact.chat";
export const CONTACT_MESSAGE_COLLECTION = "social.familysocial.contact.message";
export const CONTACT_MEMBER_COLLECTION = "social.familysocial.contact.member";
/** Mailbox where other people leave contact requests. Only its owner can read it. */
export const CONTACT_INBOX_SPACE_TYPE = "social.familysocial.contact.inbox";
export const CONTACT_INBOX_SPACE_KEY = "self";
export const CONTACT_REQUEST_COLLECTION = "social.familysocial.contact.request";
export const CONTACT_DECLINED_COLLECTION = "social.familysocial.contact.declined";
export const SPACE_POLICY_COLLECTION = "com.atproto.space.policy";
export const MEMBERSPACE_MEMBER_COLLECTION = "com.atproto.memberspace.member";
export const MEMBERSPACE_POLICY = "com.atproto.memberspace.policy";
export const ROLE_COLLECTION = "org.atgrp.role";
export const MEMBER_ROLE = "member";
export const ADMIN_ROLE = "admin";
export const SPACE_CREATE_PERMISSION = "space:*?manage=create";

export const HOME_VIEW_ID = "home";

export function spaceUri(did: string, spaceType: string, skey: string): string {
  return `at:space/${did}/${spaceType}/${skey}`;
}

export function momentsSpaceUri(groupDid: string): string {
  return spaceUri(groupDid, MOMENTS_SPACE_TYPE, MOMENTS_SPACE_KEY);
}

export function messengerSpaceUri(groupDid: string): string {
  return spaceUri(groupDid, MESSENGER_SPACE_TYPE, MESSENGER_SPACE_KEY);
}

export function groupChatId(groupDid: string): string {
  return `group:${groupDid}`;
}

export function contactChatId(did: string): string {
  return `contact:${did}`;
}

export function parseChatId(
  chatId: string,
): { kind: "group"; did: string } | { kind: "contact"; did: string } | null {
  if (chatId.startsWith("group:")) {
    const did = chatId.slice("group:".length);
    return did.startsWith("did:") ? { kind: "group", did } : null;
  }
  if (chatId.startsWith("contact:")) {
    const did = chatId.slice("contact:".length);
    return did.startsWith("did:") ? { kind: "contact", did } : null;
  }
  return null;
}

export function isMessengerOnlyDescription(description: string | undefined): boolean {
  return Boolean(description?.includes(MESSENGER_ONLY_MARKER));
}

export function isContactChatDescription(description: string | undefined): boolean {
  return Boolean(description?.includes(CONTACT_CHAT_MARKER));
}

export function sortedDidPair(didA: string, didB: string): [string, string] {
  return didA.localeCompare(didB) <= 0 ? [didA, didB] : [didB, didA];
}

export function contactChatDescription(didA: string, didB: string): string {
  const [left, right] = sortedDidPair(didA, didB);
  return `${CONTACT_CHAT_MARKER} ${left} ${right}`;
}

export function contactChatPeer(
  description: string | undefined,
  selfDid: string,
): string | null {
  if (!isContactChatDescription(description) || !description) return null;
  const dids = description
    .slice(description.indexOf(CONTACT_CHAT_MARKER) + CONTACT_CHAT_MARKER.length)
    .trim()
    .split(/\s+/)
    .filter((value) => value.startsWith("did:"));
  if (dids.length !== 2 || !dids.includes(selfDid)) return null;
  return dids.find((did) => did !== selfDid) ?? null;
}

/** Record keys cannot hold `%`, which only localhost did:web ports use. */
export function didRecordKey(did: string): string {
  return did.replace(/%3A/g, ":");
}

export function recordKeyDid(rkey: string): string {
  return rkey.replace(/^(did:web:[^:]+):(\d+)$/, "$1%3A$2");
}

export function contactSpaceUri(ownerDid: string, peerDid: string): string {
  return spaceUri(ownerDid, CONTACT_SPACE_TYPE, didRecordKey(peerDid));
}

export function contactInboxSpaceUri(did: string): string {
  return spaceUri(did, CONTACT_INBOX_SPACE_TYPE, CONTACT_INBOX_SPACE_KEY);
}

export function spaceAuthority(space: string): string {
  return space.slice("at:space/".length).split("/")[0] ?? "";
}

export function inboxSpaceUri(did: string): string {
  return spaceUri(did, INBOX_SPACE_TYPE, INBOX_SPACE_KEY);
}

export function membersSpaceUri(groupDid: string): string {
  return spaceUri(groupDid, MEMBERS_SPACE_TYPE, MEMBERS_SPACE_KEY);
}

export function metaSpaceUri(groupDid: string): string {
  return spaceUri(groupDid, META_SPACE_TYPE, META_SPACE_KEY);
}
