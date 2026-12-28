import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyCredentialSig } from "@atproto/space";
import type { MemberSession } from "@/lib/atproto/session";

type Json = Record<string, unknown>;
type Policy = { $type: string; publicRead?: boolean; publicWrite?: boolean; publishPolicy?: boolean; publishMembers?: boolean };
type Space = {
  policy: Policy;
  deleted: boolean;
  members: Map<string, { read: boolean; write: boolean }>;
  writers: Map<string, boolean>;
};

class Xrpc extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** An in-memory stand-in for several public PDSes with Spaces. */
class FakeNetwork {
  spaces = new Map<string, Space>();
  spaceRecords = new Map<string, Map<string, Json>>();
  repoRecords = new Map<string, Map<string, Json>>();
  credentials = new Map<string, { space: string; key: string }>();
  failures = new Map<string, Xrpc | Error>();
  private seq = 0;

  pds(did: string) {
    return `https://${did.split(":").at(-1)}.pds.example`;
  }

  session(did: string): MemberSession {
    return {
      did,
      handle: `${did.split(":").at(-1)}.bsky.social`,
      scope: "",
      dpopJwk: {},
      oauth: {
        fetchHandler: async (path: string, init?: RequestInit) =>
          this.handle(new URL(path, this.pds(did)), init, did),
      },
    } as unknown as MemberSession;
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    if (url.hostname === "plc.directory") {
      const did = decodeURIComponent(url.pathname.slice(1));
      return Response.json({
        id: did,
        alsoKnownAs: [`at://${did.split(":").at(-1)}.bsky.social`],
        service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: this.pds(did) }],
      });
    }
    return this.handle(url, init);
  };

  records(space: string, repo: string) {
    const key = `${space} ${repo}`;
    let map = this.spaceRecords.get(key);
    if (!map) this.spaceRecords.set(key, (map = new Map()));
    return map;
  }

  repo(did: string) {
    let map = this.repoRecords.get(did);
    if (!map) this.repoRecords.set(did, (map = new Map()));
    return map;
  }

  private authority(space: string) {
    return space.slice("at:space/".length).split("/")[0]!;
  }

  private active(space: string) {
    const found = this.spaces.get(space);
    if (!found || found.deleted) throw new Xrpc(400, "SpaceNotFound");
    return found;
  }

  private notify(space: string, repo: string) {
    const found = this.spaces.get(space);
    if (!found || found.deleted) return;
    const member = found.members.get(repo);
    const allowed =
      repo === this.authority(space) || (member ? member.write : found.policy.publicWrite === true);
    if (allowed) found.writers.set(repo, true);
  }

  private async credential(init: RequestInit | undefined, space: string, audience: string) {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const token = headers.authorization?.replace("Atproto-Space-Credential ", "") ?? "";
    const cred = this.credentials.get(token);
    if (!cred) throw new Xrpc(401, "MissingJwt");
    await verifyCredentialSig(headers, cred.key as `did:key:${string}`);
    if (headers["atproto-space-audience"] !== audience) throw new Xrpc(401, "BadSpaceAudience");
    if (cred.space !== space) throw new Xrpc(400, "InvalidCredential");
  }

  private async handle(url: URL, init: RequestInit | undefined, caller?: string): Promise<Response> {
    const method = url.pathname.replace("/xrpc/", "");
    const q = Object.fromEntries(url.searchParams.entries());
    const body = (init?.body ? JSON.parse(String(init.body)) : {}) as Json & Record<string, string>;
    try {
      const failure = this.failures.get(method);
      if (failure) throw failure;
      return Response.json(await this.dispatch(method, q, body, init, caller));
    } catch (error) {
      if (error instanceof Xrpc) {
        return Response.json({ error: error.code, message: error.code }, { status: error.status });
      }
      return Response.json({ error: "InternalServerError", message: String(error) }, { status: 500 });
    }
  }

  fail(method: string, code = "InternalServerError", status = 500) {
    this.failures.set(method, new Xrpc(status, code));
  }

  private async dispatch(
    method: string,
    q: Record<string, string>,
    body: Json & Record<string, string>,
    init: RequestInit | undefined,
    caller?: string,
  ): Promise<unknown> {
    const me = caller ?? "";
    switch (method) {
      case "com.atproto.repo.listRecords":
        return {
          records: [...this.repo(q.repo!).entries()]
            .filter(([key]) => key.startsWith(`${q.collection}/`))
            .map(([key, value]) => ({ uri: `at://${q.repo}/${key}`, value })),
        };
      case "com.atproto.repo.getRecord": {
        const value = this.repo(q.repo!).get(`${q.collection}/${q.rkey}`);
        if (!value) throw new Xrpc(400, "RecordNotFound");
        return { uri: `at://${q.repo}/${q.collection}/${q.rkey}`, value };
      }
      case "com.atproto.repo.putRecord":
        this.repo(me).set(`${body.collection}/${body.rkey}`, body.record as unknown as Json);
        return { uri: `at://${me}/${body.collection}/${body.rkey}`, cid: "cid" };
      case "com.atproto.space.createSpace": {
        const space = `at:space/${me}/${body.spaceType}/${body.skey}`;
        const existing = this.spaces.get(space);
        if (existing && !existing.deleted) throw new Xrpc(400, "SpaceAlreadyExists");
        const policy = body.policy as unknown as Policy;
        this.spaces.set(space, { policy, deleted: false, members: new Map(), writers: new Map() });
        if (policy.publishPolicy) {
          this.records(space, me).set("com.atproto.space.policy/self", { policy });
          this.notify(space, me);
        }
        return { space };
      }
      case "com.atproto.space.getSpace":
        return { space: q.space, policy: this.active(q.space!).policy };
      case "com.atproto.space.deleteSpace": {
        const found = this.spaces.get(body.space!);
        if (!found) throw new Xrpc(400, "SpaceNotFound");
        found.deleted = true;
        this.records(body.space!, me).clear();
        return {};
      }
      case "com.atproto.memberspace.putMembers": {
        const found = this.active(body.space!);
        for (const m of body.members as unknown as { did: string; read: boolean; write: boolean }[]) {
          found.members.set(m.did, { read: m.read, write: m.write });
          if (found.policy.publishMembers) {
            this.records(body.space!, me).set(`com.atproto.memberspace.member/${m.did}`, {
              read: m.read,
              write: m.write,
            });
          }
        }
        return {};
      }
      case "com.atproto.memberspace.listMembers":
        return {
          members: [...this.active(q.space!).members.entries()].map(([did, m]) => ({ did, ...m })),
        };
      case "com.atproto.space.createRecord":
      case "com.atproto.space.putRecord": {
        const rkey = body.rkey ?? `r${String(++this.seq).padStart(6, "0")}`;
        this.records(body.space!, me).set(`${body.collection}/${rkey}`, body.record as unknown as Json);
        this.notify(body.space!, me);
        return { uri: `${body.space}/${me}/${body.collection}/${rkey}`, cid: "cid" };
      }
      case "com.atproto.space.deleteRecord":
        this.records(body.space!, me).delete(`${body.collection}/${body.rkey}`);
        return {};
      case "com.atproto.space.clearRecords": {
        const map = this.records(body.space!, me);
        for (const key of [...map.keys()]) {
          if (!key.startsWith("com.atproto.")) map.delete(key);
        }
        return {};
      }
      case "com.atproto.space.removeWriter": {
        const found = this.active(body.space!);
        if (found.writers.has(body.repo!)) found.writers.set(body.repo!, false);
        return {};
      }
      case "com.atproto.space.getDelegationToken":
        return { token: `${me}|${q.space}` };
      case "com.atproto.space.authorizeSpaceSync": {
        const found = this.spaces.get(body.space!);
        if (found?.deleted) throw new Xrpc(400, "SpaceDeleted");
        const active = this.active(body.space!);
        const [did, space] = body.delegationToken!.split("|");
        if (space !== body.space) throw new Xrpc(400, "InvalidDelegationToken");
        const allowed =
          did === this.authority(body.space!) ||
          active.policy.publicRead === true ||
          active.members.get(did!)?.read === true;
        if (!allowed) throw new Xrpc(400, "SpaceNotFound");
        const credential = `cred${++this.seq}`;
        this.credentials.set(credential, { space: body.space!, key: body.credentialKey! });
        return { credential };
      }
      case "com.atproto.space.listRecords": {
        if (caller) {
          if (caller !== q.repo) throw new Xrpc(400, "RepoNotFound");
        } else {
          await this.credential(init, q.space!, q.repo!);
        }
        const all = [...this.records(q.space!, q.repo!).entries()]
          .filter(([key]) => key.startsWith(`${q.collection}/`))
          .sort(([a], [b]) => b.localeCompare(a))
          .filter(([key]) => !q.cursor || key < q.cursor);
        const limit = Number(q.limit ?? 50);
        const page = all.slice(0, limit);
        return {
          records: page.map(([key, value]) => {
            const [collection, rkey] = key.split("/");
            return { collection, rkey, cid: "cid", value };
          }),
          cursor: page.length < limit ? undefined : page.at(-1)?.[0],
        };
      }
      case "com.atproto.space.listWriters": {
        await this.credential(init, q.space!, this.authority(q.space!));
        const found = this.active(q.space!);
        return {
          repos: [...found.writers.entries()].map(([repo, live]) =>
            live ? { repo, repoRev: "rev", spaceRev: "rev" } : { repo, spaceRev: "rev" },
          ),
        };
      }
      default:
        throw new Xrpc(501, "MethodNotImplemented");
    }
  }
}

vi.mock("./host", () => ({
  hostQuery: vi.fn(),
  hostProcedure: vi.fn(),
  groupSpaceProcedure: vi.fn(),
  groupSpaceQuery: vi.fn(),
  resolveHostHandle: vi.fn(),
  requireGroupHostUrl: vi.fn(() => "https://family-social-group-host.fly.dev"),
  HostError: class HostError extends Error {},
}));

import { clearPdsCache, resolvePdsForDid } from "@/lib/atproto/identity";
import { loadThread, sendChatMessage } from "./chat";
import { contactStateKey, listContactRelations, saveContactRelation } from "./contact-state";
import {
  ensureContactChat,
  hiddenContactDids,
  listContactChatConversations,
  redeemContactInvites,
  removeContactForBoth,
  requestPendingContact,
  syncAcceptedContactNotices,
} from "./contacts";
import {
  acceptDirectRequest,
  clearDirectChatChecks,
  contactSpacePolicy,
  declineDirectRequest,
  ensureContactInbox,
  listIncomingContactRequests,
  syncDirectRelation,
  verifyDirectChat,
} from "./direct-contacts";
import { groupSpaceProcedure, hostProcedure, hostQuery } from "./host";
import { loadMessengerInbox } from "./inbox";
import { listContactRequests } from "./interactions";
import {
  CONTACT_CHAT_MARKER,
  CONTACT_MEMBER_COLLECTION,
  CONTACT_MESSAGE_COLLECTION,
  CONTACT_REQUEST_COLLECTION,
  CONTACT_STATE_COLLECTION,
  contactChatDescription,
  contactInboxSpaceUri,
  contactSpaceUri,
  didRecordKey,
  recordKeyDid,
} from "./lexicons";
import { clearSpaceCredentials, listSpaceRepoRecords, listSpaceWriters, spaceCredential } from "./space-access";

const ALICE = "did:plc:alice";
const BOB = "did:plc:bob";
const EVE = "did:plc:eve";
const FAMILY = "did:plc:family";

let net: FakeNetwork;
let alice: MemberSession;
let bob: MemberSession;

function sharedFamily(members: string[]) {
  vi.mocked(hostQuery).mockImplementation(async (_s, method) => {
    if (method === "org.atgrp.internal.getActorGroups") {
      return { groups: [{ did: FAMILY, handle: "family.example" }] };
    }
    if (method === "org.atgrp.internal.getGroup") {
      return { group: { did: FAMILY, handle: "family.example", description: "Family" }, spaces: [] };
    }
    if (method === "org.atgrp.internal.listMembers") {
      return { members: members.map((did) => ({ actor: { did } })) };
    }
    return {};
  });
}

async function connect() {
  await requestPendingContact(alice, BOB);
  await acceptDirectRequest(bob, ALICE);
  await syncAcceptedContactNotices(alice);
}

function state(owner: string, peer: string) {
  return net.repo(owner).get(`${CONTACT_STATE_COLLECTION}/${contactStateKey(peer)}`);
}

beforeEach(async () => {
  vi.resetAllMocks();
  vi.useRealTimers();
  clearPdsCache();
  clearSpaceCredentials();
  clearDirectChatChecks();
  net = new FakeNetwork();
  vi.stubGlobal("fetch", net.fetch);
  vi.mocked(hostQuery).mockResolvedValue({});
  alice = net.session(ALICE);
  bob = net.session(BOB);
  await redeemContactInvites(alice);
  await redeemContactInvites(bob);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("one-to-one contact chats", () => {
  it("opens a leftover contact group as a one-to-one request without creating a messenger Space", async () => {
    const legacyDid = "did:plc:chatpair";
    vi.mocked(hostQuery).mockImplementation(async (_s, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return {
          groups: [
            {
              did: legacyDid,
              handle: "dm-pair.family-social-group-host.fly.dev",
              displayName: "Chat with bob.bsky.social",
              memberCount: 2,
            },
          ],
        };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: legacyDid,
            handle: "dm-pair.family-social-group-host.fly.dev",
            displayName: "Chat with bob.bsky.social",
            description: contactChatDescription(ALICE, BOB),
            memberCount: 2,
          },
          spaces: [],
        };
      }
      if (method === "org.atgrp.internal.listMembers") {
        return { members: [{ actor: { did: ALICE } }, { actor: { did: BOB } }] };
      }
      return {};
    });
    vi.mocked(groupSpaceProcedure).mockRejectedValue(
      new Error(
        "Creating this Space needs a group role with space.create. Sign in as a group admin so FamilySocial can create it, or grant the member role space.create.",
      ),
    );

    await expect(listContactChatConversations(alice)).resolves.toEqual([
      expect.objectContaining({ id: `contact:${BOB}`, kind: "contact" }),
    ]);
    const thread = await loadThread(alice, `contact:${BOB}`);
    expect(thread.messages).toEqual([]);
    expect(thread.blockers.join(" ")).not.toMatch(/space\.create|messenger Space/);
    expect(thread.blockers[0]).toMatch(/accept the contact request/);
    await expect(sendChatMessage(alice, `contact:${BOB}`, "hi")).rejects.toThrow(/accept/);
    await expect(sendChatMessage(alice, `group:${legacyDid}`, "hi")).rejects.toThrow(/accept/);
    await expect(loadThread(alice, `group:${legacyDid}`)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/accept the contact request/)],
    });
    const space = net.spaces.get(contactSpaceUri(ALICE, BOB));
    expect(space?.policy).toEqual(contactSpacePolicy());
    expect([...(space?.members.keys() ?? [])]).toEqual([BOB]);
    expect(groupSpaceProcedure).not.toHaveBeenCalled();
    expect(hostProcedure).not.toHaveBeenCalled();

    vi.mocked(hostQuery).mockImplementation(async (_s, method) => {
      if (method === "org.atgrp.internal.getActorGroups") {
        return { groups: [{ did: legacyDid, handle: "dm-pair.example", displayName: "Chat" }] };
      }
      if (method === "org.atgrp.internal.getGroup") {
        return {
          group: {
            did: legacyDid,
            handle: "dm-pair.example",
            displayName: "Chat",
            description: CONTACT_CHAT_MARKER,
          },
          spaces: [],
        };
      }
      return {};
    });
    await expect(loadThread(alice, `group:${legacyDid}`)).resolves.toEqual({
      messages: [],
      blockers: ["This contact chat is no longer open."],
    });
    await expect(sendChatMessage(alice, `group:${legacyDid}`, "hi")).rejects.toThrow(/no longer open/);
    expect(groupSpaceProcedure).not.toHaveBeenCalled();
  });

  it("keeps a request pending until the other person accepts", async () => {
    await expect(requestPendingContact(alice, BOB)).resolves.toMatchObject({ did: BOB, pending: true });
    expect(hostProcedure).not.toHaveBeenCalled();
    const space = net.spaces.get(contactSpaceUri(ALICE, BOB));
    expect(space?.policy).toEqual(contactSpacePolicy());
    expect([...(space?.members.keys() ?? [])]).toEqual([BOB]);

    await expect(listContactChatConversations(alice)).resolves.toEqual([]);
    await expect(loadThread(alice, `contact:${BOB}`)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/accept the contact request/)],
    });
    await expect(sendChatMessage(alice, `contact:${BOB}`, "hi")).rejects.toThrow(/accept/);
    await expect(ensureContactChat(bob, ALICE)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/sent you a contact request/)],
    });
    await expect(requestPendingContact(bob, ALICE)).rejects.toThrow(/sent you a contact request/);
    await expect(listContactRequests(bob)).resolves.toEqual([
      expect.objectContaining({ did: ALICE, groupDid: "", name: "alice.bsky.social" }),
    ]);
  });

  it("connects both people, notifies only the inviter, and exchanges messages", async () => {
    await requestPendingContact(alice, BOB);
    await acceptDirectRequest(bob, ALICE);
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([]);

    await expect(syncAcceptedContactNotices(alice)).resolves.toEqual([
      expect.objectContaining({ peerDid: BOB, status: "accepted", direct: true }),
    ]);
    await expect(syncAcceptedContactNotices(bob)).resolves.toEqual([]);
    expect(net.records(contactInboxSpaceUri(BOB), ALICE).size).toBe(0);

    await expect(listContactChatConversations(alice)).resolves.toEqual([
      expect.objectContaining({ id: `contact:${BOB}`, kind: "contact" }),
    ]);
    await expect(listContactChatConversations(bob)).resolves.toEqual([
      expect.objectContaining({ id: `contact:${ALICE}` }),
    ]);

    const sent = await sendChatMessage(alice, `contact:${BOB}`, "Hello Bob");
    expect(sent.uri).toContain(`${contactSpaceUri(ALICE, BOB)}/${ALICE}/${CONTACT_MESSAGE_COLLECTION}/`);
    await new Promise((resolve) => setTimeout(resolve, 2));
    await sendChatMessage(bob, `contact:${ALICE}`, "Hi Alice");

    const thread = await loadThread(bob, `contact:${ALICE}`);
    expect(thread.blockers).toEqual([]);
    expect(thread.messages.map((m) => [m.text, m.mine, m.id])).toEqual([
      ["Hello Bob", false, sent.uri],
      ["Hi Alice", true, expect.any(String)],
    ]);

    const inbox = await loadMessengerInbox(alice);
    expect(inbox.items).toEqual([
      expect.objectContaining({ chatId: `contact:${BOB}`, preview: "Hi Alice", mine: false }),
    ]);
    await expect(loadMessengerInbox(alice)).resolves.toMatchObject({ items: [{ preview: "Hi Alice" }] });
    await expect(loadMessengerInbox(bob)).resolves.toMatchObject({
      items: [expect.objectContaining({ chatId: `contact:${ALICE}`, mine: true })],
    });
    await expect(requestPendingContact(alice, BOB)).rejects.toThrow(/already contacts/);
    await expect(requestPendingContact(bob, ALICE)).rejects.toThrow(/already contacts/);
    expect(hostProcedure).not.toHaveBeenCalled();
  });

  it("does not let a third person read the chat", async () => {
    await connect();
    await sendChatMessage(alice, `contact:${BOB}`, "secret");
    const eve = net.session(EVE);
    const space = contactSpaceUri(ALICE, BOB);
    await expect(spaceCredential(eve, space)).rejects.toMatchObject({ code: "SpaceNotFound" });
    await expect(ensureContactChat(eve, ALICE)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/Send a contact request/)],
    });
    await expect(verifyDirectChat(eve, { peerDid: ALICE, space })).rejects.toThrow(/not limited/);
    await expect(verifyDirectChat(alice, { peerDid: EVE, space })).rejects.toThrow(/not limited/);
  });

  it("refuses a chat Space that is public or has extra members", async () => {
    await connect();
    const space = contactSpaceUri(ALICE, BOB);
    net.records(space, ALICE).set(`com.atproto.memberspace.member/${EVE}`, { read: true, write: true });
    await expect(sendChatMessage(bob, `contact:${ALICE}`, "x")).rejects.toThrow(/not limited/);
    net.spaces.get(space)!.policy = { ...contactSpacePolicy(), publicRead: true };
    await expect(loadThread(alice, `contact:${BOB}`)).resolves.toMatchObject({
      messages: [],
      blockers: [expect.stringMatching(/not limited/)],
    });
  });

  it("ignores messages addressed to someone else", async () => {
    await connect();
    const space = contactSpaceUri(ALICE, BOB);
    net.records(space, ALICE).set(`${CONTACT_MESSAGE_COLLECTION}/zz`, {
      text: "stray",
      recipient: EVE,
      createdAt: new Date().toISOString(),
    });
    await expect(loadThread(bob, `contact:${ALICE}`)).resolves.toEqual({ messages: [], blockers: [] });
    await expect(loadMessengerInbox(bob)).resolves.toMatchObject({ items: [] });
  });

  it("declines a request and keeps it hidden when it is delivered again", async () => {
    await requestPendingContact(alice, BOB);
    await declineDirectRequest(bob, ALICE);
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([]);

    const request = net.records(contactInboxSpaceUri(BOB), ALICE).get(`${CONTACT_REQUEST_COLLECTION}/self`)!;
    request.deliveredAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    await expect(syncAcceptedContactNotices(alice)).resolves.toEqual([]);
    expect(net.spaces.get(contactInboxSpaceUri(BOB))!.writers.get(ALICE)).toBe(true);
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([]);
    expect(state(ALICE, BOB)?.status).toBe("pending");

    await new Promise((resolve) => setTimeout(resolve, 2));
    await requestPendingContact(alice, BOB);
    await expect(listIncomingContactRequests(bob)).resolves.toHaveLength(1);
  });

  it("delivers a request once the other person has a mailbox", async () => {
    const carol = net.session("did:plc:carol");
    await requestPendingContact(alice, carol.did);
    await expect(listIncomingContactRequests(carol)).resolves.toEqual([]);
    net.records(contactInboxSpaceUri(carol.did), ALICE).clear();
    await syncAcceptedContactNotices(alice);
    await expect(listIncomingContactRequests(carol)).resolves.toHaveLength(1);
  });

  it("hides expired and malformed requests", async () => {
    await requestPendingContact(alice, BOB);
    const request = net.records(contactInboxSpaceUri(BOB), ALICE).get(`${CONTACT_REQUEST_COLLECTION}/self`)!;
    request.createdAt = "2020-01-01T00:00:00.000Z";
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([]);
    await expect(acceptDirectRequest(bob, ALICE)).rejects.toThrow(/no longer waiting/);
    await expect(declineDirectRequest(bob, BOB)).rejects.toThrow(/no longer waiting/);
    request.createdAt = new Date().toISOString();
    request.space = contactSpaceUri(EVE, BOB);
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([]);
  });

  it("refuses to accept a request whose Space was deleted", async () => {
    await requestPendingContact(alice, BOB);
    net.spaces.get(contactSpaceUri(ALICE, BOB))!.deleted = true;
    await expect(acceptDirectRequest(bob, ALICE)).rejects.toThrow(/no longer waiting/);
    net.fail("com.atproto.space.authorizeSpaceSync");
    await expect(acceptDirectRequest(bob, ALICE)).rejects.toThrow(/InternalServerError/);
  });

  it("merges requests both people sent at the same time", async () => {
    await requestPendingContact(alice, BOB);
    const bobs = net.records(contactInboxSpaceUri(BOB), ALICE);
    const saved = bobs.get(`${CONTACT_REQUEST_COLLECTION}/self`)!;
    bobs.clear();
    await requestPendingContact(bob, ALICE);
    bobs.set(`${CONTACT_REQUEST_COLLECTION}/self`, saved);
    await acceptDirectRequest(bob, ALICE);
    expect(net.spaces.get(contactSpaceUri(BOB, ALICE))!.deleted).toBe(true);
    expect(state(BOB, ALICE)?.status).toBe("joined");
  });

  it("removes the contact for both people when the inviter removes it", async () => {
    await connect();
    await sendChatMessage(bob, `contact:${ALICE}`, "bye");
    await new Promise((resolve) => setTimeout(resolve, 2));
    await removeContactForBoth(alice, BOB);
    const space = contactSpaceUri(ALICE, BOB);
    expect(net.spaces.get(space)!.deleted).toBe(true);
    await expect(ensureContactChat(alice, BOB)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/removed/)],
    });
    await expect(ensureContactChat(bob, ALICE)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/removed/)],
    });
    expect(state(BOB, ALICE)?.status).toBe("removed");
    expect(net.records(space, BOB).size).toBe(0);
    await expect(listContactChatConversations(bob)).resolves.toEqual([]);
  });

  it("removes the contact for both people when the invitee removes it", async () => {
    await connect();
    await new Promise((resolve) => setTimeout(resolve, 2));
    await removeContactForBoth(bob, ALICE);
    const space = contactSpaceUri(ALICE, BOB);
    expect(net.records(space, BOB).has(`${CONTACT_MEMBER_COLLECTION}/self`)).toBe(false);
    await expect(hiddenContactDids(alice, [], [BOB])).resolves.toEqual(new Set([BOB]));
    await expect(syncAcceptedContactNotices(alice)).resolves.toEqual([]);
    expect(net.spaces.get(space)!.deleted).toBe(true);
    expect(state(ALICE, BOB)?.status).toBe("removed");

    await new Promise((resolve) => setTimeout(resolve, 2));
    await requestPendingContact(bob, ALICE);
    await acceptDirectRequest(alice, BOB);
    await expect(listContactChatConversations(bob)).resolves.toEqual([
      expect.objectContaining({ did: ALICE }),
    ]);
    await expect(hiddenContactDids(alice, [], [BOB])).resolves.toEqual(new Set());
  });

  it("closes the invitee's chat when the Space is gone", async () => {
    await connect();
    net.spaces.get(contactSpaceUri(ALICE, BOB))!.deleted = true;
    clearSpaceCredentials();
    await expect(loadMessengerInbox(bob)).resolves.toEqual({ items: [], blockers: [] });
    await expect(ensureContactChat(bob, ALICE)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/removed/)],
    });
  });

  it("closes the chat when the invitee left the Space", async () => {
    await connect();
    net.records(contactSpaceUri(ALICE, BOB), BOB).clear();
    await expect(loadMessengerInbox(alice)).resolves.toMatchObject({ items: [] });
    await expect(ensureContactChat(alice, BOB)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/removed/)],
    });
  });

  it("starts over from an earlier joined chat", async () => {
    await connect();
    net.records(contactSpaceUri(ALICE, BOB), BOB).delete(`${CONTACT_MEMBER_COLLECTION}/self`);
    await expect(requestPendingContact(bob, ALICE)).resolves.toMatchObject({ pending: true });
    expect(state(BOB, ALICE)?.status).toBe("pending");
  });

  it("opens a shared group member's chat without waiting for a contact invite", async () => {
    sharedFamily([ALICE, BOB]);
    const opened = await ensureContactChat(alice, BOB);
    expect(opened.direct).toEqual({
      peerDid: BOB,
      space: contactSpaceUri(ALICE, BOB),
    });
    expect(opened.blockers).toEqual([]);
    expect(state(ALICE, BOB)?.status).toBe("pending");
    expect(hostProcedure).not.toHaveBeenCalled();
    await expect(requestPendingContact(alice, BOB)).resolves.toMatchObject({ pending: false });
    await expect(ensureContactChat(alice, ALICE)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/yourself/)],
    });
  });

  it("makes shared group members contacts without a Notifications invite", async () => {
    const { syncSharedGroupContacts } = await import("./contacts");
    sharedFamily([ALICE, BOB]);
    await syncSharedGroupContacts(alice);
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([
      expect.objectContaining({ did: ALICE }),
    ]);
    await expect(listContactRequests(bob)).resolves.toEqual([]);
    await syncSharedGroupContacts(bob);
    await expect(listIncomingContactRequests(bob)).resolves.toEqual([]);
    await expect(ensureContactChat(bob, ALICE)).resolves.toMatchObject({
      blockers: [],
      direct: expect.objectContaining({ peerDid: ALICE }),
    });
    await expect(ensureContactChat(alice, BOB)).resolves.toMatchObject({
      blockers: [],
      direct: expect.objectContaining({ peerDid: BOB }),
    });
  });

  it("does not reopen a shared member who removed this person", async () => {
    sharedFamily([ALICE, BOB]);
    await saveContactRelation(bob, { peerDid: ALICE, status: "removed", createdAt: new Date().toISOString() });
    await expect(ensureContactChat(alice, BOB)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/removed/)],
    });
    await expect(listContactRelations(alice, BOB)).resolves.toHaveLength(1);
  });

  it("reports failures without creating groups", async () => {
    await connect();
    net.fail("com.atproto.space.listRecords");
    await expect(loadThread(alice, `contact:${BOB}`)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/InternalServerError/)],
    });
    await expect(loadMessengerInbox(alice)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/Could not watch a contact chat/)],
    });
    await expect(syncAcceptedContactNotices(bob)).resolves.toEqual([]);
    net.failures.clear();

    net.fail("com.atproto.space.createSpace");
    await expect(ensureContactInbox(alice)).rejects.toThrow(/InternalServerError/);
    net.failures.clear();
    net.fail("com.atproto.space.deleteSpace");
    await expect(removeContactForBoth(alice, BOB)).rejects.toThrow(/InternalServerError/);
    net.failures.clear();
    net.fail("com.atproto.space.authorizeSpaceSync");
    clearSpaceCredentials();
    const [relation] = await listContactRelations(bob);
    await expect(syncDirectRelation(bob, relation!)).rejects.toThrow(/InternalServerError/);
    await expect(listIncomingContactRequests(bob)).rejects.toThrow(/InternalServerError/);
  });

  it("reports a failed message read", async () => {
    await connect();
    const original = net.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
      String(input).includes(CONTACT_MESSAGE_COLLECTION)
        ? new Response("nope", { status: 502 })
        : original(input, init),
    );
    await expect(loadThread(alice, `contact:${BOB}`)).resolves.toMatchObject({
      blockers: [expect.stringMatching(/Could not read messages in this contact chat/)],
    });
  });
});

describe("space access", () => {
  it("pages records and refreshes a rejected credential", async () => {
    await connect();
    const space = contactSpaceUri(ALICE, BOB);
    for (let i = 0; i < 101; i += 1) {
      net.records(space, ALICE).set(`${CONTACT_MESSAGE_COLLECTION}/${String(i).padStart(4, "0")}`, {});
    }
    await expect(listSpaceRepoRecords(bob, space, ALICE, CONTACT_MESSAGE_COLLECTION)).resolves.toHaveLength(101);
    net.credentials.clear();
    await expect(listSpaceRepoRecords(bob, space, ALICE, CONTACT_MESSAGE_COLLECTION, 1)).resolves.toHaveLength(1);
    net.fail("com.atproto.space.listRecords", "RepoNotFound", 400);
    await expect(listSpaceRepoRecords(bob, space, BOB, CONTACT_MESSAGE_COLLECTION)).resolves.toEqual([]);
  });

  it("pages writers", async () => {
    const inbox = contactInboxSpaceUri(BOB);
    const writers = net.spaces.get(inbox)!.writers;
    for (let i = 0; i < 100; i += 1) writers.set(`did:plc:w${i}`, true);
    await expect(listSpaceWriters(bob, inbox)).resolves.toHaveLength(100);
  });

  it("only resolves public HTTPS PDS endpoints", async () => {
    await expect(resolvePdsForDid("did:key:abc")).rejects.toThrow(/PDS/);
    const respond = (endpoint: unknown, ok = true) =>
      (async () =>
        ok
          ? Response.json({ service: [{ id: "#atproto_pds", serviceEndpoint: endpoint }] })
          : new Response("", { status: 404 })) as typeof fetch;
    for (const endpoint of ["http://pds.example", "https://localhost", "https://10.0.0.1", 5, "::"]) {
      await expect(resolvePdsForDid(EVE, respond(endpoint))).rejects.toThrow(/PDS/);
    }
    await expect(resolvePdsForDid(EVE, respond("", false))).rejects.toThrow(/PDS/);
    await expect(resolvePdsForDid("did:web:eve.example", respond("https://pds.example/"))).resolves.toBe(
      "https://pds.example",
    );
    expect(recordKeyDid(didRecordKey("did:web:localhost%3A2583"))).toBe("did:web:localhost%3A2583");
  });
});
