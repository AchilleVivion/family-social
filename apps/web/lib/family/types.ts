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
};

export type Conversation = {
  id: string;
  kind: ChatKind;
  name: string;
  handle?: string;
  did?: string;
  groupDid?: string;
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
};

export type ChatMessage = {
  id: string;
  chatId: string;
  author: string;
  authorDid: string;
  text: string;
  when: string;
  mine: boolean;
};

export type FamilyBootstrap = {
  groups: FamilyGroup[];
  conversations: Conversation[];
  canCreateGroup: boolean;
  inviteCodeRequired: boolean;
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
