export type MenuId = "moments" | "profile" | "settings" | "notifications";

export type GroupKind = "famileo" | "messenger-only";

export type ChatKind = "famileo-group" | "messenger-group" | "contact";

export type FamilyGroup = {
  did: string;
  handle: string;
  name: string;
  description: string;
  memberCount: number;
  kind: GroupKind;
  momentsSpace: string | null;
  messengerSpace: string | null;
  avatarUrl?: string | null;
  viewerIsAdmin?: boolean;
  viewerCanInvite?: boolean;
};

export type GroupMember = {
  did: string;
  handle: string;
  isAdmin: boolean;
};

export type FamilyInvite = {
  groupDid: string;
  handle: string;
  name: string;
  message: string;
  createdAt: string;
};

export type ContactRequest = {
  /** Legacy contact group. Empty for one-to-one contact requests. */
  groupDid: string;
  space?: string;
  handle: string;
  name: string;
  did?: string;
  message: string;
  createdAt: string;
};

export type ConversationPref = {
  chatId: string;
  name?: string;
  icon?: string;
};

export type Conversation = {
  id: string;
  kind: ChatKind;
  name: string;
  handle?: string;
  did?: string;
  groupDid?: string;
  icon?: string;
  avatarUrl?: string | null;
  lastMessageAt?: string;
  viewerIsAdmin?: boolean;
};

export type MomentComment = {
  id: string;
  author: string;
  authorDid: string;
  text: string;
  when: string;
  createdAt: string;
};

export type MomentReaction = {
  emoji: string;
  count: number;
  mine: boolean;
};

export type Moment = {
  id: string;
  groupDid: string;
  groupName: string;
  author: string;
  authorDid: string;
  caption: string;
  when: string;
  photoUrl: string | null;
  photoLabel: string;
  createdAt: string;
  comments: MomentComment[];
  reactions: MomentReaction[];
  viewerReaction: string | null;
};

export type MessageSendStatus = "sending" | "sent" | "failed";

export type ChatMessage = {
  id: string;
  chatId: string;
  author: string;
  authorDid: string;
  text: string;
  when: string;
  mine: boolean;
  createdAt?: string;
  status?: MessageSendStatus;
};

export type InboxItem = {
  chatId: string;
  conversationName: string;
  messageId: string;
  author: string;
  preview: string;
  createdAt: string;
  mine: boolean;
};

export type InboxResponse = {
  items: InboxItem[];
  blockers: string[];
};

export type LiveMessageEvent = InboxItem & {
  text: string;
};

export type FamilyBootstrap = {
  groups: FamilyGroup[];
  conversations: Conversation[];
  invites: FamilyInvite[];
  contactRequests: ContactRequest[];
  canCreateGroup: boolean;
  inviteCodeRequired: boolean;
  blockers: string[];
};

export type NoticeItem = {
  id: string;
  kind: "invite" | "contact-request" | "contact-accepted" | "moment";
  title: string;
  preview: string;
  createdAt: string;
};

export type NotificationsResponse = {
  invites: FamilyInvite[];
  contactRequests: ContactRequest[];
  notices: NoticeItem[];
  blockers: string[];
};

export type ReadCursors = {
  baselineAt: string;
  notificationsOpenedAt: string;
  chats: Record<string, string>;
};

export type UnreadSummary = {
  notifications: number;
  messages: number;
  groups: number;
  chats: Record<string, number>;
};

export type ReadStateResponse = {
  cursors: ReadCursors;
  unread: UnreadSummary;
  blockers: string[];
};

export type FeedResponse = {
  moments: Moment[];
  blockers: string[];
};

export type ThreadResponse = {
  messages: ChatMessage[];
  blockers: string[];
};
