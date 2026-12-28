import type { MemberSession } from "@/lib/atproto/session";
import { GRAIN_PHOTO_MAX_BYTES } from "@/lib/photo-upload";
import { authorName } from "./authors";
import {
  createMemberSpaceRecord,
  ensureGroupSpaces,
  listSpaceRecords,
  loadMembershipGroups,
  requireMembership,
} from "./groups";
import { imageAspectRatio } from "./image";
import {
  HOME_VIEW_ID,
  MOMENTS_COMMENT_COLLECTION,
  MOMENTS_PHOTO_COLLECTION,
  MOMENTS_POST_COLLECTION,
  MOMENTS_REACTION_COLLECTION,
} from "./lexicons";
import { formatWhen } from "./time";
import type {
  FamilyGroup,
  FeedResponse,
  Moment,
  MomentComment,
  MomentReaction,
} from "./types";

type BlobRef = {
  ref?: { $link?: string } | string;
  mimeType?: string;
};

type SpaceRecord = {
  uri: string;
  repo: string;
  value: Record<string, unknown>;
  createdAt: string;
};

function blobCid(blob: BlobRef | undefined): string | null {
  if (!blob?.ref) return null;
  if (typeof blob.ref === "string") return blob.ref;
  return blob.ref.$link ?? null;
}

function photoUrl(opts: {
  groupDid: string;
  space: string;
  repo: string;
  cid: string;
}): string {
  const params = new URLSearchParams({
    group: opts.groupDid,
    space: opts.space,
    repo: opts.repo,
    cid: opts.cid,
  });
  return `/api/family/blob?${params}`;
}

function captionFromRecord(value: Record<string, unknown>): string {
  if (typeof value.alt === "string" && value.alt.trim()) return value.alt;
  if (typeof value.text === "string" && value.text.trim()) return value.text;
  if (typeof value.caption === "string" && value.caption.trim()) return value.caption;
  return "Photo";
}

function photoFromRecord(value: Record<string, unknown>): BlobRef | undefined {
  if (value.photo && typeof value.photo === "object") return value.photo as BlobRef;
  const embed = value.embed as { images?: { image?: BlobRef }[] } | undefined;
  return embed?.images?.[0]?.image;
}

function recordTime(record: SpaceRecord): string {
  return typeof record.value.createdAt === "string"
    ? record.value.createdAt
    : record.createdAt;
}

async function commentsBySubject(
  records: SpaceRecord[],
  authors: Map<string, string>,
): Promise<Map<string, MomentComment[]>> {
  const grouped = new Map<string, MomentComment[]>();
  for (const record of records) {
    const value = record.value ?? {};
    const subject = typeof value.subject === "string" ? value.subject : "";
    const text = typeof value.text === "string" ? value.text.trim() : "";
    if (!subject || !text) continue;
    const createdAt = recordTime(record);
    const comments = grouped.get(subject) ?? [];
    comments.push({
      id: record.uri,
      author: await authorName(record.repo, authors),
      authorDid: record.repo,
      text,
      when: formatWhen(createdAt),
      createdAt,
    });
    grouped.set(subject, comments);
  }
  for (const comments of grouped.values()) {
    comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  return grouped;
}

function reactionsBySubject(
  records: SpaceRecord[],
  viewerDid: string,
): Map<string, { reactions: MomentReaction[]; viewerReaction: string | null }> {
  const latest = new Map<string, Map<string, { emoji: string; createdAt: string }>>();
  for (const record of records) {
    const value = record.value ?? {};
    const subject = typeof value.subject === "string" ? value.subject : "";
    const emoji = typeof value.emoji === "string" ? value.emoji.trim() : "";
    if (!subject || !emoji) continue;
    const byAuthor = latest.get(subject) ?? new Map();
    const createdAt = recordTime(record);
    const previous = byAuthor.get(record.repo);
    if (!previous || previous.createdAt <= createdAt) {
      byAuthor.set(record.repo, { emoji, createdAt });
    }
    latest.set(subject, byAuthor);
  }

  const grouped = new Map<
    string,
    { reactions: MomentReaction[]; viewerReaction: string | null }
  >();
  for (const [subject, byAuthor] of latest) {
    const counts = new Map<string, { count: number; mine: boolean }>();
    let viewerReaction: string | null = null;
    for (const [did, reaction] of byAuthor) {
      const current = counts.get(reaction.emoji) ?? { count: 0, mine: false };
      current.count += 1;
      if (did === viewerDid) {
        current.mine = true;
        viewerReaction = reaction.emoji;
      }
      counts.set(reaction.emoji, current);
    }
    grouped.set(subject, {
      reactions: [...counts.entries()]
        .map(([emoji, item]) => ({ emoji, count: item.count, mine: item.mine }))
        .sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji)),
      viewerReaction,
    });
  }
  return grouped;
}

async function momentsFromGroup(
  session: MemberSession,
  group: FamilyGroup,
  authors: Map<string, string>,
): Promise<{ moments: Moment[]; blockers: string[] }> {
  const ensured = await ensureGroupSpaces(session, group);
  const ready = ensured.group;
  if (!ready.momentsSpace) {
    return {
      moments: [],
      blockers:
        ensured.blockers.length > 0
          ? ensured.blockers
          : [
              `${ready.name} has no moments Space yet. Creating one needs a group admin on group-host 0.10.0.`,
            ],
    };
  }

  const blockers: string[] = [...ensured.blockers];
  let records: SpaceRecord[];
  let commentRecords: SpaceRecord[] = [];
  let reactionRecords: SpaceRecord[] = [];
  try {
    records = [
      ...(await listSpaceRecords(
        session,
        ready.did,
        ready.momentsSpace,
        MOMENTS_PHOTO_COLLECTION,
      )),
      ...(await listSpaceRecords(
        session,
        ready.did,
        ready.momentsSpace,
        MOMENTS_POST_COLLECTION,
      )),
    ];
  } catch (error) {
    return {
      moments: [],
      blockers: [
        ...blockers,
        error instanceof Error
          ? `Could not read moments in ${ready.name}: ${error.message}`
          : `Could not read moments in ${ready.name}.`,
      ],
    };
  }

  try {
    commentRecords = await listSpaceRecords(
      session,
      ready.did,
      ready.momentsSpace,
      MOMENTS_COMMENT_COLLECTION,
    );
    reactionRecords = await listSpaceRecords(
      session,
      ready.did,
      ready.momentsSpace,
      MOMENTS_REACTION_COLLECTION,
    );
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Could not read comments or reactions in ${ready.name}: ${error.message}`
        : `Could not read comments or reactions in ${ready.name}.`,
    );
  }

  const comments = await commentsBySubject(commentRecords, authors);
  const reactions = reactionsBySubject(reactionRecords, session.did);
  const moments: Moment[] = [];
  for (const record of records) {
    const value = record.value ?? {};
    const type = typeof value.$type === "string" ? value.$type : "";
    if (type !== MOMENTS_PHOTO_COLLECTION && type !== MOMENTS_POST_COLLECTION) {
      continue;
    }
    const cid = blobCid(photoFromRecord(value));
    const createdAt = recordTime(record);
    const attached = reactions.get(record.uri);
    moments.push({
      id: record.uri,
      groupDid: ready.did,
      groupName: ready.name,
      author: await authorName(record.repo, authors),
      authorDid: record.repo,
      caption: captionFromRecord(value),
      when: formatWhen(createdAt),
      photoUrl: cid
        ? photoUrl({
            groupDid: ready.did,
            space: ready.momentsSpace,
            repo: record.repo,
            cid,
          })
        : null,
      photoLabel: captionFromRecord(value),
      createdAt,
      comments: comments.get(record.uri) ?? [],
      reactions: attached?.reactions ?? [],
      viewerReaction: attached?.viewerReaction ?? null,
    });
  }
  return { moments, blockers };
}

export async function loadFeed(
  session: MemberSession,
  viewId: string,
): Promise<FeedResponse> {
  const authors = new Map<string, string>();
  const groups = await loadMembershipGroups(session);
  const famileo = groups.filter((group) => group.kind === "famileo");

  if (viewId !== HOME_VIEW_ID) {
    await requireMembership(session, viewId);
    const group = famileo.find((item) => item.did === viewId);
    if (!group) {
      return {
        moments: [],
        blockers: ["That Moments group is not in your membership list."],
      };
    }
    const loaded = await momentsFromGroup(session, group, authors);
    return {
      moments: loaded.moments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      blockers: loaded.blockers,
    };
  }

  const blockers: string[] = [];
  const moments: Moment[] = [];
  for (const group of famileo) {
    const loaded = await momentsFromGroup(session, group, authors);
    moments.push(...loaded.moments);
    blockers.push(...loaded.blockers);
  }
  moments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { moments, blockers };
}

export async function shareMoment(
  session: MemberSession,
  groupDid: string,
  caption: string,
  photo?: { bytes: Buffer; mimeType: string },
): Promise<void> {
  await requireMembership(session, groupDid);
  const groups = await loadMembershipGroups(session);
  const group = groups.find((item) => item.did === groupDid);
  if (!group || group.kind !== "famileo") {
    throw new Error("Moments can only be shared in a Moments group you belong to.");
  }
  const ensured = await ensureGroupSpaces(session, group);
  const ready = ensured.group;
  if (!ready.momentsSpace) {
    throw new Error(
      ensured.blockers[0] ||
        "This group has no moments Space, and one could not be created.",
    );
  }

  if (photo) {
    if (photo.bytes.length > GRAIN_PHOTO_MAX_BYTES) {
      throw new Error("Grain photos must be 1 MB or smaller.");
    }
    const uploaded = await session.oauth.fetchHandler("/xrpc/com.atproto.repo.uploadBlob", {
      method: "POST",
      headers: { "content-type": photo.mimeType },
      body: new Uint8Array(photo.bytes),
    });
    const blob = (await uploaded.json()) as { blob?: unknown; message?: string };
    if (!uploaded.ok || !blob.blob) {
      throw new Error(blob.message || "Could not upload the photo to your PDS.");
    }
    await createMemberSpaceRecord(session, ready.momentsSpace, MOMENTS_PHOTO_COLLECTION, {
      alt: caption || "Photo",
      photo: blob.blob,
      aspectRatio: imageAspectRatio(photo.bytes),
      createdAt: new Date().toISOString(),
    });
    return;
  }

  await createMemberSpaceRecord(session, ready.momentsSpace, MOMENTS_POST_COLLECTION, {
    text: caption,
    createdAt: new Date().toISOString(),
  });
}
