import type { MemberSession } from "@/lib/atproto/session";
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
  MOMENTS_PHOTO_COLLECTION,
  MOMENTS_POST_COLLECTION,
} from "./lexicons";
import { formatWhen } from "./time";
import type { FamilyGroup, FeedResponse, Moment } from "./types";

const GRAIN_PHOTO_MAX_BYTES = 1_000_000;

type BlobRef = {
  ref?: { $link?: string } | string;
  mimeType?: string;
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
  let records;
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

  const moments: Moment[] = [];
  for (const record of records) {
    const value = record.value ?? {};
    const type = typeof value.$type === "string" ? value.$type : "";
    if (type !== MOMENTS_PHOTO_COLLECTION && type !== MOMENTS_POST_COLLECTION) {
      continue;
    }
    const cid = blobCid(photoFromRecord(value));
    moments.push({
      id: record.uri,
      groupDid: ready.did,
      groupName: ready.name,
      author: await authorName(record.repo, authors),
      authorDid: record.repo,
      caption: captionFromRecord(value),
      when: formatWhen(
        typeof value.createdAt === "string" ? value.createdAt : record.createdAt,
      ),
      photoUrl: cid
        ? photoUrl({
            groupDid: ready.did,
            space: ready.momentsSpace,
            repo: record.repo,
            cid,
          })
        : null,
      photoLabel: captionFromRecord(value),
      createdAt:
        typeof value.createdAt === "string" ? value.createdAt : record.createdAt,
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
        blockers: ["That Famileo group is not in your membership list."],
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
    throw new Error("Moments can only be shared in a Famileo group you belong to.");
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
