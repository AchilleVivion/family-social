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

export const moments: Moment[] = [
  {
    id: "m1",
    groupId: "family",
    author: "Grandma June",
    initials: "GJ",
    caption: "Sunday roast is on. Come hungry, leave with leftovers.",
    when: "2 hours ago",
    photoLabel: "Sunday table",
    photoFrom: "#c45c26",
    photoTo: "#e8b86d",
  },
  {
    id: "m2",
    groupId: "family",
    author: "Leo",
    initials: "LE",
    caption: "First snow of the year in the backyard. The dog is thrilled.",
    when: "Yesterday",
    photoLabel: "Backyard snow",
    photoFrom: "#4f6d7a",
    photoTo: "#c9d6df",
  },
  {
    id: "m3",
    groupId: "family",
    author: "Priya",
    initials: "PR",
    caption: "Birthday candles, slightly crooked cake, everyone singing.",
    when: "Yesterday",
    photoLabel: "Birthday cake",
    photoFrom: "#8b3a4a",
    photoTo: "#f0c27a",
  },
  {
    id: "m4",
    groupId: "family",
    author: "Uncle Marc",
    initials: "UM",
    caption: "Garden tomatoes finally turned. Sauce night this weekend.",
    when: "2 days ago",
    photoLabel: "Tomato vines",
    photoFrom: "#2f6b3a",
    photoTo: "#d4a017",
  },
  {
    id: "m5",
    groupId: "family",
    author: "Sam",
    initials: "SA",
    caption: "School concert. Front row, tissues ready.",
    when: "3 days ago",
    photoLabel: "School stage",
    photoFrom: "#3d4c8a",
    photoTo: "#d9a066",
  },
  {
    id: "m6",
    groupId: "family",
    author: "Nana Rose",
    initials: "NR",
    caption: "Photo from the old album: the lake house, summer of '98.",
    when: "4 days ago",
    photoLabel: "Lake house",
    photoFrom: "#1f6f8b",
    photoTo: "#f2e3c6",
  },
  {
    id: "m7",
    groupId: "family",
    author: "Alex Rivera",
    initials: "AR",
    caption: "Walked the long path after dinner. Lights in every window.",
    when: "5 days ago",
    photoLabel: "Evening street",
    photoFrom: "#2b2d42",
    photoTo: "#ef8354",
  },
  {
    id: "m8",
    groupId: "family",
    author: "Cousin Mira",
    initials: "CM",
    caption: "New puppy update: socks are no longer safe.",
    when: "Last week",
    photoLabel: "Puppy nap",
    photoFrom: "#6b4f3a",
    photoTo: "#e6c9a8",
  },
  {
    id: "m9",
    groupId: "maternal",
    author: "Aunt Lila",
    initials: "AL",
    caption: "Mom's side picnic. Same blanket, new cousins.",
    when: "3 hours ago",
    photoLabel: "Picnic blanket",
    photoFrom: "#3a6b4f",
    photoTo: "#f0d48a",
  },
  {
    id: "m10",
    groupId: "maternal",
    author: "Grandma June",
    initials: "GJ",
    caption: "Jam jars cooling on the sill. Raspberry this year.",
    when: "Yesterday",
    photoLabel: "Jam jars",
    photoFrom: "#9b2335",
    photoTo: "#f4c2c2",
  },
  {
    id: "m11",
    groupId: "maternal",
    author: "Priya",
    initials: "PR",
    caption: "Drove up for tea. The kettle never really turns off here.",
    when: "2 days ago",
    photoLabel: "Kitchen tea",
    photoFrom: "#5c4a3a",
    photoTo: "#d8c3a5",
  },
  {
    id: "m12",
    groupId: "maternal",
    author: "Cousin Mira",
    initials: "CM",
    caption: "Found the recipe card in Grandma's handwriting.",
    when: "4 days ago",
    photoLabel: "Recipe card",
    photoFrom: "#7a5c3e",
    photoTo: "#efe4cf",
  },
  {
    id: "m13",
    groupId: "maternal",
    author: "Alex Rivera",
    initials: "AR",
    caption: "Porch swing repaired. It still squeaks on the left chain.",
    when: "Last week",
    photoLabel: "Porch swing",
    photoFrom: "#3e5c4a",
    photoTo: "#c4b49a",
  },
  {
    id: "m14",
    groupId: "maternal",
    author: "Aunt Lila",
    initials: "AL",
    caption: "Cousins choir practice in the living room. Loud and happy.",
    when: "Last week",
    photoLabel: "Living room",
    photoFrom: "#6a3d5c",
    photoTo: "#e8c39e",
  },
  {
    id: "m15",
    groupId: "paternal",
    author: "Grandpa Ed",
    initials: "GE",
    caption: "Workshop Saturday. Birdhouse number four this month.",
    when: "5 hours ago",
    photoLabel: "Workshop bench",
    photoFrom: "#4a3b2a",
    photoTo: "#c4a574",
  },
  {
    id: "m16",
    groupId: "paternal",
    author: "Uncle Marc",
    initials: "UM",
    caption: "Match on the radio, whole room leaning toward the speaker.",
    when: "Yesterday",
    photoLabel: "Radio night",
    photoFrom: "#1d3557",
    photoTo: "#e9c46a",
  },
  {
    id: "m17",
    groupId: "paternal",
    author: "Sam",
    initials: "SA",
    caption: "Fishing at dawn. One fish, many stories already.",
    when: "3 days ago",
    photoLabel: "Dawn lake",
    photoFrom: "#264653",
    photoTo: "#e9c46a",
  },
  {
    id: "m18",
    groupId: "paternal",
    author: "Leo",
    initials: "LE",
    caption: "Dad's side reunion photo. Someone always blinks.",
    when: "5 days ago",
    photoLabel: "Reunion steps",
    photoFrom: "#3d405b",
    photoTo: "#e07a5f",
  },
  {
    id: "m19",
    groupId: "paternal",
    author: "Nana Rose",
    initials: "NR",
    caption: "Train set is running again under the tree. Loop complete.",
    when: "Last week",
    photoLabel: "Train set",
    photoFrom: "#1b4332",
    photoTo: "#d4a373",
  },
  {
    id: "m20",
    groupId: "paternal",
    author: "Alex Rivera",
    initials: "AR",
    caption: "Helped Grandpa stack firewood. Hands smell like pine.",
    when: "Last week",
    photoLabel: "Firewood stack",
    photoFrom: "#5c4033",
    photoTo: "#a3b18a",
  },
];

export const seedMessages: ChatMessage[] = [
  {
    id: "c1",
    groupId: "family",
    author: "Priya",
    initials: "PR",
    text: "Who is bringing dessert on Sunday?",
    when: "09:12",
    mine: false,
  },
  {
    id: "c2",
    groupId: "family",
    author: "Alex Rivera",
    initials: "AR",
    text: "I can pick up the fruit tart.",
    when: "09:14",
    mine: true,
  },
  {
    id: "c3",
    groupId: "family",
    author: "Grandma June",
    initials: "GJ",
    text: "Roast at 1. Come earlier if you want coffee.",
    when: "09:20",
    mine: false,
  },
  {
    id: "c4",
    groupId: "family",
    author: "Leo",
    initials: "LE",
    text: "I'll be there after practice.",
    when: "09:31",
    mine: false,
  },
  {
    id: "c5",
    groupId: "family",
    author: "Uncle Marc",
    initials: "UM",
    text: "Tomatoes are coming with me.",
    when: "10:02",
    mine: false,
  },
  {
    id: "c6",
    groupId: "family",
    author: "Sam",
    initials: "SA",
    text: "Can someone grab extra chairs from the garage?",
    when: "10:18",
    mine: false,
  },
  {
    id: "c7",
    groupId: "family",
    author: "Alex Rivera",
    initials: "AR",
    text: "On it. Two folding chairs in the boot.",
    when: "10:21",
    mine: true,
  },
  {
    id: "c8",
    groupId: "family",
    author: "Nana Rose",
    initials: "NR",
    text: "Save me a seat near the window, please.",
    when: "10:44",
    mine: false,
  },
  {
    id: "c9",
    groupId: "family",
    author: "Cousin Mira",
    initials: "CM",
    text: "Puppy is coming. She is house-trained, mostly.",
    when: "11:05",
    mine: false,
  },
  {
    id: "c10",
    groupId: "family",
    author: "Priya",
    initials: "PR",
    text: "Perfect. See everyone Sunday.",
    when: "11:10",
    mine: false,
  },
  {
    id: "c11",
    groupId: "maternal",
    author: "Aunt Lila",
    initials: "AL",
    text: "Picnic Saturday if the weather holds.",
    when: "08:40",
    mine: false,
  },
  {
    id: "c12",
    groupId: "maternal",
    author: "Alex Rivera",
    initials: "AR",
    text: "I can bring the lemonade.",
    when: "08:47",
    mine: true,
  },
  {
    id: "c13",
    groupId: "maternal",
    author: "Grandma June",
    initials: "GJ",
    text: "Jam jars are ready for anyone who wants one.",
    when: "09:02",
    mine: false,
  },
  {
    id: "c14",
    groupId: "maternal",
    author: "Priya",
    initials: "PR",
    text: "I'll print the old photos for the album table.",
    when: "09:15",
    mine: false,
  },
  {
    id: "c15",
    groupId: "maternal",
    author: "Cousin Mira",
    initials: "CM",
    text: "Need a ride from the station at 11.",
    when: "09:40",
    mine: false,
  },
  {
    id: "c16",
    groupId: "maternal",
    author: "Aunt Lila",
    initials: "AL",
    text: "I can do the station run.",
    when: "09:42",
    mine: false,
  },
  {
    id: "c17",
    groupId: "paternal",
    author: "Grandpa Ed",
    initials: "GE",
    text: "Workshop is open after lunch.",
    when: "12:10",
    mine: false,
  },
  {
    id: "c18",
    groupId: "paternal",
    author: "Uncle Marc",
    initials: "UM",
    text: "Match starts at 4. Radio in the den.",
    when: "12:22",
    mine: false,
  },
  {
    id: "c19",
    groupId: "paternal",
    author: "Alex Rivera",
    initials: "AR",
    text: "I'll come for the workshop and stay for the match.",
    when: "12:30",
    mine: true,
  },
  {
    id: "c20",
    groupId: "paternal",
    author: "Sam",
    initials: "SA",
    text: "Fishing tomorrow if anyone wants the spare rod.",
    when: "13:01",
    mine: false,
  },
  {
    id: "c21",
    groupId: "paternal",
    author: "Leo",
    initials: "LE",
    text: "Count me in. I'll bring coffee.",
    when: "13:08",
    mine: false,
  },
];

export function groupById(id: GroupId): PlaceholderGroup {
  const group = groups.find((item) => item.id === id);
  if (!group) {
    throw new Error(`Unknown placeholder group: ${id}`);
  }
  return group;
}

export function momentsForGroup(id: GroupId): Moment[] {
  return moments.filter((moment) => moment.groupId === id);
}

export function messagesForGroup(id: GroupId): ChatMessage[] {
  return seedMessages.filter((message) => message.groupId === id);
}
