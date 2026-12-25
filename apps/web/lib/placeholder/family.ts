/**
 * Placeholder family content for the front model.
 * No ATProto OAuth, group-host, or messenger backend is wired yet.
 */

export type GroupId = "family" | "maternal" | "paternal";

export type ChatId =
  | "chat-family"
  | "chat-maternal"
  | "chat-paternal"
  | "chat-cousins"
  | "chat-weekend"
  | "dm-june"
  | "dm-priya"
  | "dm-leo";

export type ChatKind = "famileo-group" | "messenger-group" | "contact";

export type MenuId = "moments" | "profile" | "settings" | "notifications";

export type PlaceholderUser = {
  displayName: string;
  handle: string;
  initials: string;
};

export type PlaceholderGroup = {
  id: GroupId;
  name: string;
  blurb: string;
  memberCount: number;
};

export type Conversation = {
  id: ChatId;
  kind: ChatKind;
  name: string;
  blurb: string;
  initials: string;
};

export type Moment = {
  id: string;
  groupId: GroupId;
  author: string;
  initials: string;
  caption: string;
  when: string;
  photoLabel: string;
  photoFrom: string;
  photoTo: string;
};

export type ChatMessage = {
  id: string;
  chatId: ChatId;
  author: string;
  initials: string;
  text: string;
  when: string;
  mine: boolean;
};

export const signedInUser: PlaceholderUser = {
  displayName: "Alex Rivera",
  handle: "alex.family",
  initials: "AR",
};

export const groups: PlaceholderGroup[] = [
  {
    id: "family",
    name: "The Family",
    blurb: "Everyone on this group host",
    memberCount: 12,
  },
  {
    id: "maternal",
    name: "Mom's side",
    blurb: "Sample maternal relatives",
    memberCount: 7,
  },
  {
    id: "paternal",
    name: "Dad's side",
    blurb: "Sample paternal relatives",
    memberCount: 6,
  },
];

export const conversations: Conversation[] = [
  {
    id: "chat-family",
    kind: "famileo-group",
    name: "The Family",
    blurb: "Group chat for the Famileo group",
    initials: "TF",
  },
  {
    id: "chat-maternal",
    kind: "famileo-group",
    name: "Mom's side",
    blurb: "Group chat for the Famileo group",
    initials: "MS",
  },
  {
    id: "chat-paternal",
    kind: "famileo-group",
    name: "Dad's side",
    blurb: "Group chat for the Famileo group",
    initials: "DS",
  },
  {
    id: "chat-cousins",
    kind: "messenger-group",
    name: "Cousins",
    blurb: "Messenger-only group",
    initials: "CU",
  },
  {
    id: "chat-weekend",
    kind: "messenger-group",
    name: "Weekend plans",
    blurb: "Messenger-only group",
    initials: "WP",
  },
  {
    id: "dm-june",
    kind: "contact",
    name: "Grandma June",
    blurb: "Direct message",
    initials: "GJ",
  },
  {
    id: "dm-priya",
    kind: "contact",
    name: "Priya",
    blurb: "Direct message",
    initials: "PR",
  },
  {
    id: "dm-leo",
    kind: "contact",
    name: "Leo",
    blurb: "Direct message",
    initials: "LE",
  },
];

const people = {
  GJ: "Grandma June",
  LE: "Leo",
  PR: "Priya",
  UM: "Uncle Marc",
  SA: "Sam",
  NR: "Nana Rose",
  AR: "Alex Rivera",
  CM: "Cousin Mira",
  AL: "Aunt Lila",
  GE: "Grandpa Ed",
} as const;

type PersonKey = keyof typeof people;

function moment(
  id: string,
  groupId: GroupId,
  who: PersonKey,
  caption: string,
  when: string,
  photoLabel: string,
  photoFrom: string,
  photoTo: string,
): Moment {
  return {
    id,
    groupId,
    author: people[who],
    initials: who,
    caption,
    when,
    photoLabel,
    photoFrom,
    photoTo,
  };
}

function chat(
  id: string,
  chatId: ChatId,
  who: PersonKey,
  text: string,
  when: string,
  mine = false,
): ChatMessage {
  return {
    id,
    chatId,
    author: people[who],
    initials: who,
    text,
    when,
    mine,
  };
}

export const moments: Moment[] = [
  moment("m1", "family", "GJ", "Sunday roast is on. Come hungry, leave with leftovers.", "2 hours ago", "Sunday table", "#E0007A", "#9B4D9B"),
  moment("m2", "family", "LE", "First snow of the year in the backyard. The dog is thrilled.", "Yesterday", "Backyard snow", "#0033A0", "#9B4D9B"),
  moment("m3", "family", "PR", "Birthday candles, slightly crooked cake, everyone singing.", "Yesterday", "Birthday cake", "#E0007A", "#0033A0"),
  moment("m4", "family", "UM", "Garden tomatoes finally turned. Sauce night this weekend.", "2 days ago", "Tomato vines", "#9B4D9B", "#E0007A"),
  moment("m5", "family", "SA", "School concert. Front row, tissues ready.", "3 days ago", "School stage", "#0033A0", "#E0007A"),
  moment("m6", "family", "NR", "Photo from the old album: the lake house, summer of '98.", "4 days ago", "Lake house", "#9B4D9B", "#0033A0"),
  moment("m7", "family", "AR", "Walked the long path after dinner. Lights in every window.", "5 days ago", "Evening street", "#0033A0", "#E0007A"),
  moment("m8", "family", "CM", "New puppy update: socks are no longer safe.", "Last week", "Puppy nap", "#E0007A", "#9B4D9B"),
  moment("m9", "maternal", "AL", "Mom's side picnic. Same blanket, new cousins.", "3 hours ago", "Picnic blanket", "#9B4D9B", "#E0007A"),
  moment("m10", "maternal", "GJ", "Jam jars cooling on the sill. Raspberry this year.", "Yesterday", "Jam jars", "#E0007A", "#9B4D9B"),
  moment("m11", "maternal", "PR", "Drove up for tea. The kettle never really turns off here.", "2 days ago", "Kitchen tea", "#0033A0", "#9B4D9B"),
  moment("m12", "maternal", "CM", "Found the recipe card in Grandma's handwriting.", "4 days ago", "Recipe card", "#9B4D9B", "#0033A0"),
  moment("m13", "maternal", "AR", "Porch swing repaired. It still squeaks on the left chain.", "Last week", "Porch swing", "#0033A0", "#E0007A"),
  moment("m14", "maternal", "AL", "Cousins choir practice in the living room. Loud and happy.", "Last week", "Living room", "#E0007A", "#0033A0"),
  moment("m15", "paternal", "GE", "Workshop Saturday. Birdhouse number four this month.", "5 hours ago", "Workshop bench", "#0033A0", "#9B4D9B"),
  moment("m16", "paternal", "UM", "Match on the radio, whole room leaning toward the speaker.", "Yesterday", "Radio night", "#9B4D9B", "#0033A0"),
  moment("m17", "paternal", "SA", "Fishing at dawn. One fish, many stories already.", "3 days ago", "Dawn lake", "#0033A0", "#E0007A"),
  moment("m18", "paternal", "LE", "Dad's side reunion photo. Someone always blinks.", "5 days ago", "Reunion steps", "#E0007A", "#0033A0"),
  moment("m19", "paternal", "NR", "Train set is running again under the tree. Loop complete.", "Last week", "Train set", "#9B4D9B", "#E0007A"),
  moment("m20", "paternal", "AR", "Helped Grandpa stack firewood. Hands smell like pine.", "Last week", "Firewood stack", "#0033A0", "#9B4D9B"),
];

export const seedMessages: ChatMessage[] = [
  chat("c1", "chat-family", "PR", "Who is bringing dessert on Sunday?", "09:12"),
  chat("c2", "chat-family", "AR", "I can pick up the fruit tart.", "09:14", true),
  chat("c3", "chat-family", "GJ", "Roast at 1. Come earlier if you want coffee.", "09:20"),
  chat("c4", "chat-family", "LE", "I'll be there after practice.", "09:31"),
  chat("c5", "chat-family", "UM", "Tomatoes are coming with me.", "10:02"),
  chat("c6", "chat-family", "SA", "Can someone grab extra chairs from the garage?", "10:18"),
  chat("c7", "chat-family", "AR", "On it. Two folding chairs in the boot.", "10:21", true),
  chat("c8", "chat-family", "NR", "Save me a seat near the window, please.", "10:44"),
  chat("c9", "chat-family", "CM", "Puppy is coming. She is house-trained, mostly.", "11:05"),
  chat("c10", "chat-family", "PR", "Perfect. See everyone Sunday.", "11:10"),
  chat("c11", "chat-maternal", "AL", "Picnic Saturday if the weather holds.", "08:40"),
  chat("c12", "chat-maternal", "AR", "I can bring the lemonade.", "08:47", true),
  chat("c13", "chat-maternal", "GJ", "Jam jars are ready for anyone who wants one.", "09:02"),
  chat("c14", "chat-maternal", "PR", "I'll print the old photos for the album table.", "09:15"),
  chat("c15", "chat-maternal", "CM", "Need a ride from the station at 11.", "09:40"),
  chat("c16", "chat-maternal", "AL", "I can do the station run.", "09:42"),
  chat("c17", "chat-paternal", "GE", "Workshop is open after lunch.", "12:10"),
  chat("c18", "chat-paternal", "UM", "Match starts at 4. Radio in the den.", "12:22"),
  chat("c19", "chat-paternal", "AR", "I'll come for the workshop and stay for the match.", "12:30", true),
  chat("c20", "chat-paternal", "SA", "Fishing tomorrow if anyone wants the spare rod.", "13:01"),
  chat("c21", "chat-paternal", "LE", "Count me in. I'll bring coffee.", "13:08"),
  chat("c22", "chat-cousins", "CM", "Cousins chat: movie night at mine?", "18:02"),
  chat("c23", "chat-cousins", "LE", "I'll bring popcorn.", "18:10"),
  chat("c24", "chat-cousins", "AR", "Count me in.", "18:12", true),
  chat("c25", "chat-weekend", "PR", "Anyone free Saturday morning?", "07:40"),
  chat("c26", "chat-weekend", "SA", "Market run if the weather holds.", "07:55"),
  chat("c27", "dm-june", "GJ", "Did you get the jam jars?", "16:20"),
  chat("c28", "dm-june", "AR", "Yes, thank you. Raspberry is perfect.", "16:28", true),
  chat("c29", "dm-priya", "PR", "Can you send the picnic photos?", "14:05"),
  chat("c30", "dm-priya", "AR", "Sending them after dinner.", "14:11", true),
  chat("c31", "dm-leo", "LE", "Practice ended early.", "17:02"),
  chat("c32", "dm-leo", "AR", "See you at Grandma's.", "17:06", true),
];

export function groupById(id: GroupId): PlaceholderGroup {
  const group = groups.find((item) => item.id === id);
  if (!group) {
    throw new Error(`Unknown placeholder group: ${id}`);
  }
  return group;
}

export function conversationById(id: ChatId): Conversation {
  const conversation = conversations.find((item) => item.id === id);
  if (!conversation) {
    throw new Error(`Unknown placeholder conversation: ${id}`);
  }
  return conversation;
}

export function momentsForGroup(id: GroupId): Moment[] {
  return moments.filter((item) => item.groupId === id);
}

export function messagesForChat(id: ChatId): ChatMessage[] {
  return seedMessages.filter((item) => item.chatId === id);
}

export function emptyDrafts(): Record<ChatId, string> {
  return {
    "chat-family": "",
    "chat-maternal": "",
    "chat-paternal": "",
    "chat-cousins": "",
    "chat-weekend": "",
    "dm-june": "",
    "dm-priya": "",
    "dm-leo": "",
  };
}

export function seededThreads(): Record<ChatId, ChatMessage[]> {
  return {
    "chat-family": messagesForChat("chat-family"),
    "chat-maternal": messagesForChat("chat-maternal"),
    "chat-paternal": messagesForChat("chat-paternal"),
    "chat-cousins": messagesForChat("chat-cousins"),
    "chat-weekend": messagesForChat("chat-weekend"),
    "dm-june": messagesForChat("dm-june"),
    "dm-priya": messagesForChat("dm-priya"),
    "dm-leo": messagesForChat("dm-leo"),
  };
}
