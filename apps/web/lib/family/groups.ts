import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { GROUP_ICON_MAX_BYTES } from "@/lib/photo-upload";
import {
  HostError,
  hostProcedure,
  hostQuery,
  groupSpaceProcedure,
  groupSpaceQuery,
  groupUploadBlob,
} from "./host";
import {
  ADMIN_ROLE,
  INBOX_SPACE_KEY,
  INBOX_SPACE_TYPE,
  INVITE_COLLECTION,
  MEMBER_ROLE,
  ABOUT_COLLECTION,
  MEMBERSHIP_COLLECTION,
  META_SPACE_KEY,
  META_SPACE_TYPE,
  ROLE_COLLECTION,
  SPACE_CREATE_PERMISSION,
  isContactChatDescription,
  isMessengerOnlyDescription,
  MESSENGER_ONLY_MARKER,
  MESSENGER_SPACE_KEY,
  MESSENGER_SPACE_TYPE,
  MOMENTS_SPACE_KEY,
  MOMENTS_SPACE_TYPE,
  inboxSpaceUri,
  membersSpaceUri,
  messengerSpaceUri,
  metaSpaceUri,
  momentsSpaceUri,
} from "./lexicons";
import { memberSpacePolicy } from "./policy";
import type { FamilyGroup, GroupKind } from "./types";

type GroupViewBasic = {
  did: string;
  handle: string;
  displayName?: string;
  memberCount?: number;
};

type SpaceView = {
  uri: string;
  spaceType: string;
};

type ViewerState = {
  member?: boolean;
  roles?: { role?: string }[];
  actions?: string[];
};

type GroupDetailed = {
  group: GroupViewBasic & {
    description?: string;
    memberCount?: number;
    avatar?: string;
    meta?: string;
    viewer?: ViewerState;
  };
  spaces?: SpaceView[];
  viewer?: ViewerState;
};

export type ActorView = {
  did: string;
  handle?: string;
  canCreateGroup?: boolean;
};

function spaceOfType(spaces: SpaceView[] | undefined, spaceType: string, skey: string) {
  return (
    spaces?.find((space) => space.uri.endsWith(`/${spaceType}/${skey}`))?.uri ??
    spaces?.find((space) => space.spaceType === spaceType)?.uri ??
    null
  );
}

export function classifyGroup(opts: {
  description?: string;
  momentsSpace: string | null;
  messengerSpace: string | null;
}): GroupKind {
  if (isContactChatDescription(opts.description)) return "messenger-only";
  if (isMessengerOnlyDescription(opts.description)) return "messenger-only";
  if (!opts.momentsSpace && opts.messengerSpace) return "messenger-only";
  return "famileo";
}

export async function listActorGroups(session: MemberSession): Promise<GroupViewBasic[]> {
  const groups: GroupViewBasic[] = [];
  let cursor: string | undefined;
  do {
    const page = await hostQuery<{ groups: GroupViewBasic[]; cursor?: string }>(
      session,
      "org.atgrp.internal.getActorGroups",
      { actor: session.did, limit: 100, cursor },
    );
    groups.push(...(page.groups ?? []));
    cursor = page.cursor;
  } while (cursor);
  return groups;
}

export async function getGroupDetails(
  session: MemberSession,
  groupDid: string,
): Promise<GroupDetailed> {
  return hostQuery<GroupDetailed>(session, "org.atgrp.internal.getGroup", {
    group: groupDid,
  });
}

export async function requireMembership(
  session: MemberSession,
  groupDid: string,
): Promise<GroupViewBasic> {
  const groups = await listActorGroups(session);
  const found = groups.find((group) => group.did === groupDid);
  if (!found) {
    throw new HostError(
      403,
      "NotAMember",
      "You are not a member of that group.",
    );
  }
  return found;
}

export async function loadFamilyGroup(
  session: MemberSession,
  basic: GroupViewBasic,
): Promise<FamilyGroup> {
  const details = await getGroupDetails(session, basic.did);
  const description = details.group.description ?? "";
  const momentsSpace = spaceOfType(details.spaces, MOMENTS_SPACE_TYPE, MOMENTS_SPACE_KEY);
  const messengerSpace = spaceOfType(
    details.spaces,
    MESSENGER_SPACE_TYPE,
    MESSENGER_SPACE_KEY,
  );
  const avatarCid = details.group.avatar?.trim() || "";
  const viewer = details.viewer ?? details.group.viewer;
  const roles = new Set(
    (viewer?.roles ?? []).map((item) => item.role).filter(Boolean),
  );
  const actions = viewer?.actions ?? [];
  return {
    did: basic.did,
    handle: details.group.handle || basic.handle,
    name: details.group.displayName || basic.displayName || basic.handle,
    description,
    memberCount: details.group.memberCount ?? basic.memberCount ?? 0,
    kind: classifyGroup({ description, momentsSpace, messengerSpace }),
    momentsSpace,
    messengerSpace,
    avatarUrl: avatarCid
      ? `/api/family/avatar?group=${encodeURIComponent(basic.did)}&cid=${encodeURIComponent(avatarCid)}`
      : null,
    viewerIsAdmin: roles.has(ADMIN_ROLE) || actions.includes("group.configure"),
    viewerCanInvite:
      roles.has(ADMIN_ROLE) ||
      actions.includes("invite") ||
      actions.includes("group.configure"),
  };
}

export async function loadMembershipGroups(session: MemberSession): Promise<FamilyGroup[]> {
  const basics = await listActorGroups(session);
  const loaded = await Promise.all(basics.map((group) => loadFamilyGroup(session, group)));
  return loaded;
}

export async function getActorSelf(session: MemberSession): Promise<ActorView> {
  return hostQuery<ActorView>(session, "org.atgrp.internal.getActor", {
    actor: session.did,
  });
}

/** Unique host handle label: `fs-` plus 16 lowercase hex characters. */
export function generateGroupAddressId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `fs-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function generatedGroupHandle(hostUrl: string, addressId = generateGroupAddressId()): string {
  return `${addressId}.${new URL(hostUrl).host}`;
}

function handleTaken(error: unknown): boolean {
  if (!(error instanceof HostError)) return false;
  return error.code === "HandleTaken" || /handle.?taken|already taken/i.test(error.message);
}

async function createGroupWithGeneratedHandle(
  session: MemberSession,
  input: {
    displayName: string;
    description: string;
    hostUrl: string;
  },
): Promise<{ did: string; handle: string }> {
  let lastError: unknown = new Error("Could not create the group.");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const handle = generatedGroupHandle(input.hostUrl);
    try {
      const created = await hostProcedure<{ did: string }>(
        session,
        "org.atgrp.internal.createGroup",
        {
          handle,
          displayName: input.displayName,
          description: input.description,
          joinPolicy: "invite",
          metaPublicRead: true,
        },
      );
      return { did: created.did, handle };
    } catch (error) {
      lastError = error;
      if (!handleTaken(error)) throw error;
    }
  }
  throw lastError;
}

function cannotActAsGroup(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return /no role of yours may act as the group|no role of yours may make spaces/i.test(
    message,
  );
}

function spaceAlreadyExists(error: unknown): boolean {
  if (error instanceof HostError && error.code === "SpaceAlreadyExists") return true;
  return error instanceof Error && /SpaceAlreadyExists|already exists/i.test(error.message);
}

async function createGroupSpace(
  session: MemberSession,
  groupDid: string,
  uri: string,
  spaceType: string,
  skey: string,
): Promise<string> {
  const created = await groupSpaceProcedure<{ space: string }>(
    session,
    groupDid,
    uri,
    "com.atproto.space.createSpace",
    { spaceType, skey, policy: memberSpacePolicy() },
  );
  return created.space || uri;
}

function rolePermissions(value: Record<string, unknown> | undefined): string[] {
  if (!Array.isArray(value?.permissions)) return [];
  return value.permissions.filter((item): item is string => typeof item === "string");
}

/**
 * Default `member` carries no group permissions, so a plain member cannot
 * call `createSpace`. An admin who can assign `member` may add `space.create`.
 * Members then create missing modality Spaces. Posting still writes the
 * member's own repo and does not store messages on this server.
 */
async function grantMembersSpaceCreate(
  session: MemberSession,
  groupDid: string,
): Promise<boolean> {
  const space = membersSpaceUri(groupDid);
  try {
    const current = await groupSpaceQuery<{ value?: Record<string, unknown> }>(
      session,
      groupDid,
      space,
      "com.atproto.space.getRecord",
      {
        space,
        repo: groupDid,
        collection: ROLE_COLLECTION,
        rkey: MEMBER_ROLE,
      },
    );
    const value = current.value ?? {};
    const permissions = rolePermissions(value);
    if (permissions.includes(SPACE_CREATE_PERMISSION)) return true;
    await groupSpaceProcedure(session, groupDid, space, "com.atproto.space.putRecord", {
      space,
      repo: groupDid,
      collection: ROLE_COLLECTION,
      rkey: MEMBER_ROLE,
      record: {
        ...value,
        $type: ROLE_COLLECTION,
        displayName: typeof value.displayName === "string" ? value.displayName : "Member",
        default: value.default !== false,
        permissions: [...permissions, SPACE_CREATE_PERMISSION],
      },
    });
    return true;
  } catch {
    return false;
  }
}

async function ensureSpace(
  session: MemberSession,
  groupDid: string,
  spaceType: string,
  skey: string,
  existing: string | null,
): Promise<string> {
  if (existing) return existing;
  const uri =
    skey === MOMENTS_SPACE_KEY && spaceType === MOMENTS_SPACE_TYPE
      ? momentsSpaceUri(groupDid)
      : messengerSpaceUri(groupDid);
  try {
    const created = await createGroupSpace(session, groupDid, uri, spaceType, skey);
    await grantMembersSpaceCreate(session, groupDid);
    return created;
  } catch (error) {
    if (spaceAlreadyExists(error)) return uri;
    if (cannotActAsGroup(error) && (await grantMembersSpaceCreate(session, groupDid))) {
      try {
        return await createGroupSpace(session, groupDid, uri, spaceType, skey);
      } catch (retryError) {
        if (spaceAlreadyExists(retryError)) return uri;
        throw retryError;
      }
    }
    if (cannotActAsGroup(error)) {
      throw new HostError(
        403,
        "Forbidden",
        "Creating this Space needs a group role with space.create. Sign in as a group admin so FamilySocial can create it, or grant the member role space.create.",
      );
    }
    throw error;
  }
}

export async function createFamilyGroup(
  session: MemberSession,
  input: {
    displayName: string;
    kind: GroupKind;
    inviteCode?: string;
    hostUrl: string;
  },
): Promise<{ group: FamilyGroup; blockers: string[] }> {
  const blockers: string[] = [];
  if (input.inviteCode?.trim()) {
    await hostProcedure(session, "org.atgrp.internal.redeemInviteCode", {
      code: input.inviteCode.trim(),
    });
  }

  const description =
    input.kind === "messenger-only"
      ? MESSENGER_ONLY_MARKER
      : `Moments group for ${input.displayName}`;

  const created = await createGroupWithGeneratedHandle(session, {
    displayName: input.displayName,
    description,
    hostUrl: input.hostUrl,
  });
  const handle = created.handle;

  try {
    if (input.kind === "famileo") {
      await ensureSpace(
        session,
        created.did,
        MOMENTS_SPACE_TYPE,
        MOMENTS_SPACE_KEY,
        null,
      );
    }
    await ensureSpace(
      session,
      created.did,
      MESSENGER_SPACE_TYPE,
      MESSENGER_SPACE_KEY,
      null,
    );
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? `Group created, but modality Spaces could not be created: ${error.message}`
        : "Group created, but modality Spaces could not be created.",
    );
  }

  const group = await loadFamilyGroup(session, {
    did: created.did,
    handle,
    displayName: input.displayName,
  });
  return { group, blockers };
}

export async function ensureGroupSpaces(
  session: MemberSession,
  group: FamilyGroup,
): Promise<{ group: FamilyGroup; blockers: string[] }> {
  const blockers: string[] = [];
  if (group.kind === "famileo" && !group.momentsSpace) {
    try {
      group = {
        ...group,
        momentsSpace: await ensureSpace(
          session,
          group.did,
          MOMENTS_SPACE_TYPE,
          MOMENTS_SPACE_KEY,
          group.momentsSpace,
        ),
      };
    } catch (error) {
      blockers.push(
        error instanceof Error
          ? `${group.name} has no moments Space, and one could not be created: ${error.message}`
          : `${group.name} has no moments Space, and one could not be created.`,
      );
    }
  }
  if (!group.messengerSpace) {
    try {
      group = {
        ...group,
        messengerSpace: await ensureSpace(
          session,
          group.did,
          MESSENGER_SPACE_TYPE,
          MESSENGER_SPACE_KEY,
          group.messengerSpace,
        ),
      };
    } catch (error) {
      blockers.push(
        error instanceof Error
          ? `${group.name} has no messenger Space, and one could not be created: ${error.message}`
          : `${group.name} has no messenger Space, and one could not be created.`,
      );
    }
  }
  return { group, blockers };
}

export async function listMembers(
  session: MemberSession,
  groupDid: string,
): Promise<{ did: string; handle?: string; roles: string[] }[]> {
  const members: { did: string; handle?: string; roles: string[] }[] = [];
  let cursor: string | undefined;
  do {
    const page = await hostQuery<{
      members: {
        actor: { did: string; handle?: string };
        roles?: { role?: string }[];
      }[];
      cursor?: string;
    }>(session, "org.atgrp.internal.listMembers", {
      group: groupDid,
      limit: 100,
      cursor,
    });
    for (const member of page.members ?? []) {
      members.push({
        did: member.actor.did,
        handle: member.actor.handle,
        roles: (member.roles ?? [])
          .map((item) => item.role)
          .filter((role): role is string => Boolean(role)),
      });
    }
    cursor = page.cursor;
  } while (cursor);
  return members;
}

type SpaceRecord = {
  uri: string;
  cid: string;
  repo: string;
  value: Record<string, unknown>;
  createdAt: string;
};

export async function listSpaceRecords(
  session: MemberSession,
  groupDid: string,
  space: string,
  collection?: string,
): Promise<SpaceRecord[]> {
  const records: SpaceRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await hostQuery<{ records: SpaceRecord[]; cursor?: string }>(
      session,
      "org.atgrp.internal.listSpaceRecords",
      { group: groupDid, space, collection, limit: 100, cursor },
    );
    records.push(...(page.records ?? []));
    cursor = page.cursor;
  } while (cursor);
  return records;
}

export async function createMemberSpaceRecord(
  session: MemberSession,
  space: string,
  collection: string,
  record: Record<string, unknown>,
): Promise<{ uri: string; cid: string }> {
  return pdsJson(session, "/xrpc/com.atproto.space.createRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      space,
      repo: session.did,
      collection,
      record: { $type: collection, ...record },
    }),
  });
}

export async function putMemberSpaceRecord(
  session: MemberSession,
  space: string,
  collection: string,
  rkey: string,
  record: Record<string, unknown>,
): Promise<{ uri: string; cid: string }> {
  return pdsJson(session, "/xrpc/com.atproto.space.putRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      space,
      repo: session.did,
      collection,
      rkey,
      record: { $type: collection, ...record },
    }),
  });
}

export async function deleteMemberSpaceRecord(
  session: MemberSession,
  space: string,
  collection: string,
  rkey: string,
): Promise<void> {
  await pdsJson(session, "/xrpc/com.atproto.space.deleteRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      space,
      repo: session.did,
      collection,
      rkey,
    }),
  });
}

function alreadyExists(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /SpaceAlreadyExists|already exists/i.test(error.message);
}

export async function ensureOwnInbox(session: MemberSession): Promise<void> {
  try {
    await pdsJson(session, "/xrpc/com.atproto.space.createSpace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        spaceType: INBOX_SPACE_TYPE,
        skey: INBOX_SPACE_KEY,
        policy: {
          $type: "com.atproto.memberspace.policy",
          publicWrite: true,
        },
      }),
    });
  } catch (error) {
    if (alreadyExists(error)) return;
    throw error;
  }
}

export async function inviteToGroup(
  session: MemberSession,
  groupDid: string,
  inviteeDid: string,
  message = "FamilySocial contact chat",
): Promise<void> {
  const inbox = inboxSpaceUri(inviteeDid);
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000);
  await groupSpaceProcedure(session, groupDid, inbox, "com.atproto.space.createRecord", {
    space: inbox,
    repo: groupDid,
    collection: INVITE_COLLECTION,
    record: {
      $type: INVITE_COLLECTION,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      message,
    },
  });
}

export async function ejectGroupMember(
  session: MemberSession,
  groupDid: string,
  memberDid: string,
): Promise<void> {
  const space = membersSpaceUri(groupDid);
  await groupSpaceProcedure(session, groupDid, space, "com.atproto.space.deleteRecord", {
    space,
    repo: groupDid,
    collection: MEMBERSHIP_COLLECTION,
    rkey: memberDid,
  });
}

export async function requestJoinGroup(
  session: MemberSession,
  groupDid: string,
): Promise<{ status: string }> {
  return hostProcedure<{ status: string }>(session, "org.atgrp.requestJoin", {
    group: groupDid,
  });
}

export async function leaveGroup(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  await hostProcedure(session, "org.atgrp.leaveGroup", { group: groupDid });
}

export async function declineInvite(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  await hostProcedure(session, "org.atgrp.internal.declineInvite", {
    group: groupDid,
  });
}

export type ActorInvite = {
  did: string;
  handle: string;
  name: string;
  message: string;
  createdAt: string;
};

export async function listActorInvites(session: MemberSession): Promise<ActorInvite[]> {
  const page = await hostQuery<{
    invites?: {
      group?: { did?: string; handle?: string; displayName?: string };
      message?: string;
      createdAt?: string;
    }[];
  }>(session, "org.atgrp.internal.getActorInvites");
  return (page.invites ?? [])
    .map((invite) => {
      const group = invite.group;
      if (!group?.did || !group.handle) return null;
      return {
        did: group.did,
        handle: group.handle,
        name: group.displayName || group.handle,
        message: invite.message ?? "",
        createdAt: invite.createdAt ?? "",
      };
    })
    .filter((invite): invite is ActorInvite => Boolean(invite));
}

function metaSpaceFor(details: GroupDetailed, groupDid: string): string {
  return (
    details.group.meta ||
    spaceOfType(details.spaces, META_SPACE_TYPE, META_SPACE_KEY) ||
    metaSpaceUri(groupDid)
  );
}

export async function updateGroupAbout(
  session: MemberSession,
  groupDid: string,
  input: {
    displayName: string;
    avatar?: { bytes: Buffer; mimeType: string } | null;
  },
): Promise<void> {
  const details = await getGroupDetails(session, groupDid);
  const space = metaSpaceFor(details, groupDid);
  const displayName = input.displayName.trim();
  if (!displayName) throw new Error("Enter a conversation name.");
  let avatar: unknown = undefined;
  if (input.avatar) {
    if (input.avatar.bytes.length > GROUP_ICON_MAX_BYTES) {
      throw new Error("Group icons must be 2 MB or smaller.");
    }
    avatar = await groupUploadBlob(
      session,
      groupDid,
      space,
      input.avatar.bytes,
      input.avatar.mimeType,
    );
  } else {
    try {
      const current = await groupSpaceQuery<{ value?: Record<string, unknown> }>(
        session,
        groupDid,
        space,
        "com.atproto.space.getRecord",
        {
          space,
          repo: groupDid,
          collection: ABOUT_COLLECTION,
          rkey: "self",
        },
      );
      avatar = current.value?.avatar;
    } catch {
      avatar = undefined;
    }
  }
  const record: Record<string, unknown> = {
    $type: ABOUT_COLLECTION,
    displayName,
    description: details.group.description ?? "",
  };
  if (avatar) record.avatar = avatar;
  await groupSpaceProcedure(session, groupDid, space, "com.atproto.space.putRecord", {
    space,
    repo: groupDid,
    collection: ABOUT_COLLECTION,
    rkey: "self",
    record,
  });
}

export async function deleteFamilyGroup(
  session: MemberSession,
  groupDid: string,
): Promise<void> {
  await hostProcedure(session, "org.atgrp.internal.deleteGroup", { group: groupDid });
}
