import { createHash } from "node:crypto";
import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { CONTACT_STATE_COLLECTION } from "./lexicons";

export type ContactRelationStatus = "pending" | "accepted" | "removed";

export type ContactRelation = {
  peerDid: string;
  peerHandle?: string;
  groupDid?: string;
  status: ContactRelationStatus;
  createdAt: string;
};

type StateRecord = {
  uri: string;
  value?: {
    peerDid?: string;
    peerHandle?: string;
    groupDid?: string;
    status?: string;
    createdAt?: string;
  };
};

export function contactStateKey(peerDid: string): string {
  return createHash("sha256").update(peerDid).digest("hex").slice(0, 24);
}

function asStatus(value: string | undefined): ContactRelationStatus | null {
  if (value === "pending" || value === "accepted" || value === "removed") return value;
  return null;
}

export async function listContactRelations(
  session: MemberSession,
  repoDid = session.did,
): Promise<ContactRelation[]> {
  const relations: ContactRelation[] = [];
  let cursor: string | undefined;
  do {
    const params = new URLSearchParams({
      repo: repoDid,
      collection: CONTACT_STATE_COLLECTION,
      limit: "100",
    });
    if (cursor) params.set("cursor", cursor);
    const page = await pdsJson<{ records?: StateRecord[]; cursor?: string }>(
      session,
      `/xrpc/com.atproto.repo.listRecords?${params.toString()}`,
    );
    for (const record of page.records ?? []) {
      const peerDid = record.value?.peerDid?.trim() ?? "";
      const status = asStatus(record.value?.status);
      if (!peerDid.startsWith("did:") || !status) continue;
      relations.push({
        peerDid,
        peerHandle: record.value?.peerHandle?.trim() || undefined,
        groupDid: record.value?.groupDid?.trim() || undefined,
        status,
        createdAt: record.value?.createdAt ?? "",
      });
    }
    cursor = page.cursor;
  } while (cursor);
  return relations;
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
