export const MOMENTS_SPACE_TYPE = "social.grain.group.pool";
export const MOMENTS_SPACE_KEY = "self";
export const MOMENTS_PHOTO_COLLECTION = "social.grain.photo";
export const MOMENTS_POST_COLLECTION = "app.bsky.feed.post";

export const MESSENGER_SPACE_TYPE = "social.kinspaces.community";
export const MESSENGER_SPACE_KEY = "chat";
export const MESSENGER_MESSAGE_COLLECTION = "social.kinspaces.chat.message";
export const GRAIN_CHAT_MESSAGE_COLLECTION = "social.grain.chat.message";

export const MESSENGER_ONLY_MARKER = "FamilySocial messenger-only group";

export const HOME_VIEW_ID = "home";

export const BSKY_CHAT_AUD = "did:web:api.bsky.chat";
export const BSKY_CHAT_PROXY = "did:web:api.bsky.chat#bsky_chat";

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
