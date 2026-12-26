import { getGroupHostUrl, groupHostServiceDid } from "@/lib/config";
import {
  getServiceAuthToken,
  type MemberSession,
} from "@/lib/atproto/session";
import { fetchWithDpop } from "./dpop";

export class HostError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HostError";
    this.status = status;
    this.code = code;
  }
}

export async function resolveHostHandle(handle: string): Promise<string | null> {
  const host = requireGroupHostUrl();
  const url = `${host}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`;
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) return null;
  const data = (await response.json()) as { did?: string };
  return data.did?.startsWith("did:") ? data.did : null;
}

export function requireGroupHostUrl(): string {
  const host = getGroupHostUrl();
  if (!host) {
    throw new HostError(
      500,
      "HostNotConfigured",
      "Set NEXT_PUBLIC_GROUP_HOST_URL or NEXT_PUBLIC_GROUP_HOST_URL_DEV.",
    );
  }
  return host;
}

type XrpcError = { error?: string; message?: string };

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  const data = (text ? JSON.parse(text) : {}) as T & XrpcError;
  if (!response.ok) {
    throw new HostError(
      response.status,
      data.error || "HostError",
      data.message || data.error || `Group host request failed (${response.status})`,
    );
  }
  return data;
}

export async function hostQuery<T>(
  session: MemberSession,
  method: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T> {
  const host = requireGroupHostUrl();
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const url = `${host}/xrpc/${method}${search.size ? `?${search}` : ""}`;
  const token = await getServiceAuthToken(session, groupHostServiceDid(host), method);
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
  });
  return readJson<T>(response);
}

export async function hostProcedure<T>(
  session: MemberSession,
  method: string,
  body: unknown,
): Promise<T> {
  const host = requireGroupHostUrl();
  const url = `${host}/xrpc/${method}`;
  const token = await getServiceAuthToken(session, groupHostServiceDid(host), method);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return readJson<T>(response);
}

export async function hostGroupImage(did: string, cid: string): Promise<Response> {
  const host = requireGroupHostUrl();
  return fetch(`${host}/img/${encodeURIComponent(did)}/${encodeURIComponent(cid)}`, {
    headers: { accept: "image/*" },
  });
}

export async function groupUploadBlob(
  session: MemberSession,
  group: string,
  space: string,
  bytes: Buffer,
  mimeType: string,
): Promise<unknown> {
  const auth = await getGroupAuth(session, group, space);
  const url = `${auth.pds.replace(/\/+$/, "")}/xrpc/com.atproto.repo.uploadBlob`;
  const response = await fetchWithDpop({
    dpopJwk: session.dpopJwk,
    url,
    accessToken: auth.accessJwt,
    scheme: "DPoP",
    init: {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": mimeType,
      },
      body: new Uint8Array(bytes),
    },
  });
  const data = await readJson<{ blob?: unknown }>(response);
  if (!data.blob) {
    throw new HostError(500, "BlobMissing", "The group host did not return an uploaded image.");
  }
  return data.blob;
}

export async function hostBlob(
  session: MemberSession,
  params: Record<string, string>,
): Promise<Response> {
  const host = requireGroupHostUrl();
  const method = "org.atgrp.internal.getSpaceBlob";
  const search = new URLSearchParams(params);
  const url = `${host}/xrpc/${method}?${search}`;
  const token = await getServiceAuthToken(session, groupHostServiceDid(host), method);
  return fetch(url, {
    headers: { authorization: `Bearer ${token}` },
  });
}

export type GroupAuth = {
  did: string;
  accessJwt: string;
  pds: string;
  collections: string[];
  expiresAt: string;
  scope?: string;
};

export async function getGroupAuth(
  session: MemberSession,
  group: string,
  space: string,
): Promise<GroupAuth> {
  const host = requireGroupHostUrl();
  const method = "org.atgrp.internal.getGroupAuth";
  const url = `${host}/xrpc/${method}`;
  const token = await getServiceAuthToken(session, groupHostServiceDid(host), method);
  // The host checks this proof with no access token, so the proof carries no ath.
  const response = await fetchWithDpop({
    dpopJwk: session.dpopJwk,
    url,
    init: {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ group, space }),
    },
  });
  return readJson<GroupAuth>(response);
}

export async function groupSpaceQuery<T>(
  session: MemberSession,
  group: string,
  space: string,
  method: string,
  params: Record<string, string>,
): Promise<T> {
  const auth = await getGroupAuth(session, group, space);
  const search = new URLSearchParams(params);
  const url = `${auth.pds.replace(/\/+$/, "")}/xrpc/${method}?${search}`;
  const response = await fetchWithDpop({
    dpopJwk: session.dpopJwk,
    url,
    accessToken: auth.accessJwt,
    scheme: "DPoP",
    init: {
      method: "GET",
      headers: { accept: "application/json" },
    },
  });
  return readJson<T>(response);
}

export async function groupSpaceProcedure<T>(
  session: MemberSession,
  group: string,
  space: string,
  method: string,
  body: unknown,
): Promise<T> {
  const auth = await getGroupAuth(session, group, space);
  const url = `${auth.pds.replace(/\/+$/, "")}/xrpc/${method}`;
  const response = await fetchWithDpop({
    dpopJwk: session.dpopJwk,
    url,
    accessToken: auth.accessJwt,
    scheme: "DPoP",
    init: {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
  });
  return readJson<T>(response);
}
