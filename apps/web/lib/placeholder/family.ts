/**
 * Placeholder family content for the front model.
 * No ATProto OAuth, group-host, or messenger backend is wired yet.
 */

export type GroupId = "family" | "maternal" | "paternal";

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
  groupId: GroupId;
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
  groupId: GroupId,
  who: PersonKey,
  text: string,
  when: string,
  mine = false,
): ChatMessage {
  return {
    id,
    groupId,
    author: people[who],
    initials: who,
    text,
    when,
    mine,
  };
}

export const moments: Moment[] = [
  moment("m1", "family", "GJ", "Sunday roast is on. Come hungry, leave with leftovers.", "2 hours ago", "Sunday table", "#c45c26", "#e8b86d"),
  moment("m2", "family", "LE", "First snow of the year in the backyard. The dog is thrilled.", "Yesterday", "Backyard snow", "#4f6d7a", "#c9d6df"),
  moment("m3", "family", "PR", "Birthday candles, slightly crooked cake, everyone singing.", "Yesterday", "Birthday cake", "#8b3a4a", "#f0c27a"),
  moment("m4", "family", "UM", "Garden tomatoes finally turned. Sauce night this weekend.", "2 days ago", "Tomato vines", "#2f6b3a", "#d4a017"),
  moment("m5", "family", "SA", "School concert. Front row, tissues ready.", "3 days ago", "School stage", "#3d4c8a", "#d9a066"),
  moment("m6", "family", "NR", "Photo from the old album: the lake house, summer of '98.", "4 days ago", "Lake house", "#1f6f8b", "#f2e3c6"),
  moment("m7", "family", "AR", "Walked the long path after dinner. Lights in every window.", "5 days ago", "Evening street", "#2b2d42", "#ef8354"),
  moment("m8", "family", "CM", "New puppy update: socks are no longer safe.", "Last week", "Puppy nap", "#6b4f3a", "#e6c9a8"),
  moment("m9", "maternal", "AL", "Mom's side picnic. Same blanket, new cousins.", "3 hours ago", "Picnic blanket", "#3a6b4f", "#f0d48a"),
  moment("m10", "maternal", "GJ", "Jam jars cooling on the sill. Raspberry this year.", "Yesterday", "Jam jars", "#9b2335", "#f4c2c2"),
  moment("m11", "maternal", "PR", "Drove up for tea. The kettle never really turns off here.", "2 days ago", "Kitchen tea", "#5c4a3a", "#d8c3a5"),
  moment("m12", "maternal", "CM", "Found the recipe card in Grandma's handwriting.", "4 days ago", "Recipe card", "#7a5c3e", "#efe4cf"),
  moment("m13", "maternal", "AR", "Porch swing repaired. It still squeaks on the left chain.", "Last week", "Porch swing", "#3e5c4a", "#c4b49a"),
  moment("m14", "maternal", "AL", "Cousins choir practice in the living room. Loud and happy.", "Last week", "Living room", "#6a3d5c", "#e8c39e"),
  moment("m15", "paternal", "GE", "Workshop Saturday. Birdhouse number four this month.", "5 hours ago", "Workshop bench", "#4a3b2a", "#c4a574"),
  moment("m16", "paternal", "UM", "Match on the radio, whole room leaning toward the speaker.", "Yesterday", "Radio night", "#1d3557", "#e9c46a"),
  moment("m17", "paternal", "SA", "Fishing at dawn. One fish, many stories already.", "3 days ago", "Dawn lake", "#264653", "#e9c46a"),
  moment("m18", "paternal", "LE", "Dad's side reunion photo. Someone always blinks.", "5 days ago", "Reunion steps", "#3d405b", "#e07a5f"),
  moment("m19", "paternal", "NR", "Train set is running again under the tree. Loop complete.", "Last week", "Train set", "#1b4332", "#d4a373"),
  moment("m20", "paternal", "AR", "Helped Grandpa stack firewood. Hands smell like pine.", "Last week", "Firewood stack", "#5c4033", "#a3b18a"),
];

export const seedMessages: ChatMessage[] = [
  chat("c1", "family", "PR", "Who is bringing dessert on Sunday?", "09:12"),
  chat("c2", "family", "AR", "I can pick up the fruit tart.", "09:14", true),
  chat("c3", "family", "GJ", "Roast at 1. Come earlier if you want coffee.", "09:20"),
  chat("c4", "family", "LE", "I'll be there after practice.", "09:31"),
  chat("c5", "family", "UM", "Tomatoes are coming with me.", "10:02"),
  chat("c6", "family", "SA", "Can someone grab extra chairs from the garage?", "10:18"),
  chat("c7", "family", "AR", "On it. Two folding chairs in the boot.", "10:21", true),
  chat("c8", "family", "NR", "Save me a seat near the window, please.", "10:44"),
  chat("c9", "family", "CM", "Puppy is coming. She is house-trained, mostly.", "11:05"),
  chat("c10", "family", "PR", "Perfect. See everyone Sunday.", "11:10"),
  chat("c11", "maternal", "AL", "Picnic Saturday if the weather holds.", "08:40"),
  chat("c12", "maternal", "AR", "I can bring the lemonade.", "08:47", true),
  chat("c13", "maternal", "GJ", "Jam jars are ready for anyone who wants one.", "09:02"),
  chat("c14", "maternal", "PR", "I'll print the old photos for the album table.", "09:15"),
  chat("c15", "maternal", "CM", "Need a ride from the station at 11.", "09:40"),
  chat("c16", "maternal", "AL", "I can do the station run.", "09:42"),
  chat("c17", "paternal", "GE", "Workshop is open after lunch.", "12:10"),
  chat("c18", "paternal", "UM", "Match starts at 4. Radio in the den.", "12:22"),
  chat("c19", "paternal", "AR", "I'll come for the workshop and stay for the match.", "12:30", true),
  chat("c20", "paternal", "SA", "Fishing tomorrow if anyone wants the spare rod.", "13:01"),
  chat("c21", "paternal", "LE", "Count me in. I'll bring coffee.", "13:08"),
];

export function groupById(id: GroupId): PlaceholderGroup {
  const group = groups.find((item) => item.id === id);
  if (!group) {
    throw new Error(`Unknown placeholder group: ${id}`);
  }
  return group;
}

export function momentsForGroup(id: GroupId): Moment[] {
  return moments.filter((item) => item.groupId === id);
}

export function messagesForGroup(id: GroupId): ChatMessage[] {
  return seedMessages.filter((item) => item.groupId === id);
}
