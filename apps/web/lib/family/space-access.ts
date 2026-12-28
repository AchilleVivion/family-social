import { P256Keypair } from "@atproto/crypto";
import { createSpaceSigHeaders } from "@atproto/space";
import { resolvePdsForDid } from "@/lib/atproto/identity";
import type { MemberSession } from "@/lib/atproto/session";
import { pdsJson } from "@/lib/atproto/session";
import { spaceAuthority } from "./lexicons";

export type SpaceRecordEntry = {
  uri: string;
  repo: string;
  collection: string;
  rkey: string;
  cid: string;
  value: Record<string, unknown>;
};

export class SpaceError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SpaceError";
    this.code = code;
    this.status = status;
  }
}

export function xrpcCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "";
}

export function isSpaceMissing(error: unknown): boolean {
  const code = xrpcCode(error);
  return code === "SpaceNotFound" || code === "SpaceDeleted" || code === "RepoNotFound";
}

type Params = Record<string, string | number | undefined>;

function search(params: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  return query.toString();
}

export function ownQuery<T>(session: MemberSession, method: string, params: Params): Promise<T> {
  return pdsJson<T>(session, `/xrpc/${method}?${search(params)}`);
}

export function ownProcedure<T>(session: MemberSession, method: string, body: unknown): Promise<T> {
  return pdsJson<T>(session, `/xrpc/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function remoteJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, redirect: "error" });
  const text = await response.text();
  let data: T & { error?: string; message?: string };
  try {
    data = (text ? JSON.parse(text) : {}) as typeof data;
  } catch {
    throw new SpaceError(response.status, "InvalidResponse", `PDS request failed (${response.status})`);
  }
  if (!response.ok) {
    throw new SpaceError(
      response.status,
      data.error || "PdsError",
      data.message || data.error || `PDS request failed (${response.status})`,
    );
  }
  return data;
}

/** Reads a public record page from the PDS that hosts `repo`. */
export async function publicRepoQuery<T>(repo: string, method: string, params: Params): Promise<T> {
  const pds = await resolvePdsForDid(repo);
  return remoteJson<T>(`${pds}/xrpc/${method}?${search(params)}`, {
    headers: { accept: "application/json" },
  });
}

type Credential = {
  token: string;
  keypair: P256Keypair;
  expires: number;
};

const CREDENTIAL_TTL_MS = 5 * 60 * 1000;
const credentials = new Map<string, Promise<Credential>>();

function credentialKey(did: string, space: string): string {
  return `${did} ${space}`;
}

export function forgetSpaceCredential(did: string, space: string): void {
  credentials.delete(credentialKey(did, space));
}

export function clearSpaceCredentials(): void {
  credentials.clear();
}

async function requestCredential(session: MemberSession, space: string): Promise<Credential> {
  const host = await resolvePdsForDid(spaceAuthority(space));
  const { token } = await ownQuery<{ token: string }>(
    session,
    "com.atproto.space.getDelegationToken",
    { space },
  );
  const keypair = await P256Keypair.create();
  const { credential } = await remoteJson<{ credential: string }>(
    `${host}/xrpc/com.atproto.space.authorizeSpaceSync`,
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ space, credentialKey: keypair.did(), delegationToken: token }),
    },
  );
  return { token: credential, keypair, expires: Date.now() + CREDENTIAL_TTL_MS };
}

/** A read credential for `space`, issued by the Space owner's PDS. */
export async function spaceCredential(
  session: MemberSession,
  space: string,
  fresh = false,
): Promise<Credential> {
  const key = credentialKey(session.did, space);
  const cached = fresh ? undefined : credentials.get(key);
  if (cached) {
    const value = await cached.catch(() => null);
    if (value && value.expires > Date.now()) return value;
  }
  if (credentials.size > 500) credentials.clear();
  const next = requestCredential(session, space);
  credentials.set(key, next);
  try {
    return await next;
  } catch (error) {
    if (credentials.get(key) === next) credentials.delete(key);
    throw error;
  }
}

async function credentialQuery<T>(
  session: MemberSession,
  space: string,
  audience: string,
  method: string,
  params: Params,
): Promise<T> {
  const host = await resolvePdsForDid(audience);
  const run = async (fresh: boolean) => {
    const credential = await spaceCredential(session, space, fresh);
    const { headers } = await createSpaceSigHeaders({
      authorization: `Atproto-Space-Credential ${credential.token}`,
      audience: audience as `did:${string}:${string}`,
      keypair: credential.keypair,
    });
    return remoteJson<T>(`${host}/xrpc/${method}?${search({ space, ...params })}`, {
      headers: { ...headers, accept: "application/json" },
    });
  };
  try {
    return await run(false);
  } catch (error) {
    if (error instanceof SpaceError && error.status === 401) return run(true);
    throw error;
  }
}

type RecordPage = {
  records?: { collection: string; rkey: string; cid: string; value?: Record<string, unknown> }[];
  cursor?: string;
};

/** Lists one account's records in a Space, newest first. */
export async function listSpaceRepoRecords(
  session: MemberSession,
  space: string,
  repo: string,
  collection: string,
  limit?: number,
): Promise<SpaceRecordEntry[]> {
  const records: SpaceRecordEntry[] = [];
  let cursor: string | undefined;
  do {
    const params = { repo, collection, limit: limit ?? 100, cursor };
    let page: RecordPage;
    try {
      page =
        repo === session.did
          ? await ownQuery<RecordPage>(session, "com.atproto.space.listRecords", { space, ...params })
          : await credentialQuery<RecordPage>(
              session,
              space,
              repo,
              "com.atproto.space.listRecords",
              params,
            );
    } catch (error) {
      if (xrpcCode(error) === "RepoNotFound") return records;
      throw error;
    }
    for (const record of page.records ?? []) {
      records.push({
        uri: `${space}/${repo}/${record.collection}/${record.rkey}`,
        repo,
        collection: record.collection,
        rkey: record.rkey,
        cid: record.cid,
        value: record.value ?? {},
      });
    }
    cursor = limit ? undefined : page.cursor;
  } while (cursor);
  return records;
}

/** Accounts that currently write to a Space. */
export async function listSpaceWriters(session: MemberSession, space: string): Promise<string[]> {
  const writers: string[] = [];
  const authority = spaceAuthority(space);
  let cursor: string | undefined;
  for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
    const page = await credentialQuery<{
      repos?: { repo: string; repoRev?: string }[];
      cursor?: string;
    }>(session, space, authority, "com.atproto.space.listWriters", { limit: 100, cursor });
    const repos = page.repos ?? [];
    for (const item of repos) {
      if (item.repoRev) writers.push(item.repo);
    }
    if (repos.length < 100 || !page.cursor) break;
    cursor = page.cursor;
  }
  return writers;
}
