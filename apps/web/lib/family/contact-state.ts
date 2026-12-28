import { createHash } from "node:crypto";
import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { CONTACT_STATE_COLLECTION } from "./lexicons";
import { publicRepoQuery } from "./space-access";

/**
 * `pending` and `accepted` are written by the person who sent the request.
 * `joined` is written by the person who accepted it.
 */
export type ContactRelationStatus = "pending" | "accepted" | "joined" | "removed";

export type ContactRelation = {
  peerDid: string;
  peerHandle?: string;
  groupDid?: string;
  /** True for one-to-one contact Spaces. Older records point at a contact group. */
  direct?: boolean;
  status: ContactRelationStatus;
  createdAt: string;
};

type StateRecord = {
  uri: string;
  value?: {
    peerDid?: string;
    peerHandle?: string;
    groupDid?: string;
    direct?: boolean;
    status?: string;
    createdAt?: string;
  };
};

type StatePage = { records?: StateRecord[]; cursor?: string };

export function contactStateKey(peerDid: string): string {
  return createHash("sha256").update(peerDid).digest("hex").slice(0, 24);
}

function asStatus(value: string | undefined): ContactRelationStatus | null {
  if (value === "pending" || value === "accepted" || value === "joined" || value === "removed") {
    return value;
  }
  return null;
}

function toRelation(record: StateRecord): ContactRelation | null {
  const peerDid = record.value?.peerDid?.trim() ?? "";
  const status = asStatus(record.value?.status);
  if (!peerDid.startsWith("did:") || !status) return null;
  return {
    peerDid,
    peerHandle: record.value?.peerHandle?.trim() || undefined,
    groupDid: record.value?.groupDid?.trim() || undefined,
    ...(record.value?.direct === true ? { direct: true } : {}),
    status,
    createdAt: record.value?.createdAt ?? "",
  };
}

export async function listContactRelations(
  session: MemberSession,
  repoDid = session.did,
): Promise<ContactRelation[]> {
  const relations: ContactRelation[] = [];
  let cursor: string | undefined;
  do {
    const params = { repo: repoDid, collection: CONTACT_STATE_COLLECTION, limit: "100", cursor };
    let page: StatePage;
    if (repoDid === session.did) {
      const query = new URLSearchParams({
        repo: repoDid,
        collection: CONTACT_STATE_COLLECTION,
        limit: "100",
      });
      if (cursor) query.set("cursor", cursor);
      page = await pdsJson<StatePage>(
        session,
        `/xrpc/com.atproto.repo.listRecords?${query.toString()}`,
      );
    } else {
      page = await publicRepoQuery<StatePage>(repoDid, "com.atproto.repo.listRecords", params);
    }
    for (const record of page.records ?? []) {
      const relation = toRelation(record);
      if (relation) relations.push(relation);
    }
    cursor = page.cursor;
  } while (cursor);
  return relations;
}

/** The relation `ownerDid` recorded about `peerDid`, read from the owner's PDS. */
export async function peerContactRelation(
  ownerDid: string,
  peerDid: string,
): Promise<ContactRelation | null> {
  try {
    const record = await publicRepoQuery<StateRecord>(ownerDid, "com.atproto.repo.getRecord", {
      repo: ownerDid,
      collection: CONTACT_STATE_COLLECTION,
      rkey: contactStateKey(peerDid),
    });
    return toRelation(record);
  } catch (error) {
    if ((error as { code?: string }).code === "RecordNotFound") return null;
    throw error;
  }
}

export async function saveContactRelation(
  session: MemberSession,
  relation: ContactRelation,
): Promise<void> {
  const peerDid = relation.peerDid.trim();
  if (!peerDid.startsWith("did:")) throw new Error("Choose a contact.");
  await pdsJson(session, "/xrpc/com.atproto.repo.putRecord", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      repo: session.did,
      collection: CONTACT_STATE_COLLECTION,
      rkey: contactStateKey(peerDid),
      record: {
        $type: CONTACT_STATE_COLLECTION,
        peerDid,
        peerHandle: relation.peerHandle?.trim() || "",
        groupDid: relation.groupDid?.trim() || "",
        ...(relation.direct ? { direct: true } : {}),
        status: relation.status,
        createdAt: relation.createdAt || new Date().toISOString(),
      },
    }),
  });
}

export async function listAcceptedContactNotices(
  session: MemberSession,
): Promise<ContactRelation[]> {
  try {
    const relations = await listContactRelations(session);
    return relations.filter((item) => item.status === "accepted");
  } catch {
    return [];
  }
}
