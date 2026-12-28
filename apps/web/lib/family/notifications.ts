import type { MemberSession } from "@/lib/atproto/session";
import { loadFeed } from "./feed";
import { HOME_VIEW_ID } from "./lexicons";
import { listAcceptedContactNotices } from "./contact-state";
import { syncAcceptedContactNotices, syncSharedGroupContacts } from "./contacts";
import { listContactRequests, listPendingInvites } from "./interactions";
import type { NoticeItem, NotificationsResponse } from "./types";

export async function loadNotifications(
  session: MemberSession,
): Promise<NotificationsResponse> {
  const blockers: string[] = [];
  let invites: NotificationsResponse["invites"] = [];
  let contactRequests: NotificationsResponse["contactRequests"] = [];
  try {
    invites = await listPendingInvites(session);
  } catch (error) {
    blockers.push(
      error instanceof Error ? error.message : "Could not read group invites.",
    );
  }
  try {
    await syncSharedGroupContacts(session);
  } catch {
    // Group membership still lists people even if the contact link is retried later.
  }
  try {
    contactRequests = await listContactRequests(session);
  } catch (error) {
    blockers.push(
      error instanceof Error ? error.message : "Could not read contact requests.",
    );
  }

  let acceptedContacts: Awaited<ReturnType<typeof listAcceptedContactNotices>> = [];
  try {
    acceptedContacts = await syncAcceptedContactNotices(session);
  } catch (error) {
    blockers.push(
      error instanceof Error
        ? error.message
        : "Could not read contact acceptance notices.",
    );
    acceptedContacts = await listAcceptedContactNotices(session);
  }

  const notices: NoticeItem[] = [
    ...invites.map((invite) => ({
      id: `invite:${invite.groupDid}`,
      kind: "invite" as const,
      title: invite.name,
      preview: invite.message || "Group invite",
      createdAt: invite.createdAt,
    })),
    ...contactRequests.map((request) => ({
      id: `contact:${request.space ? request.did : request.groupDid}`,
      kind: "contact-request" as const,
      title: request.name,
      preview: request.message || "Contact request",
      createdAt: request.createdAt,
    })),
    ...acceptedContacts.map((item) => ({
      id: `contact-accepted:${item.peerDid}`,
      kind: "contact-accepted" as const,
      title: item.peerHandle || item.peerDid,
      preview: `${item.peerHandle || item.peerDid} accepted your contact request. You are now contacts.`,
      createdAt: item.createdAt,
    })),
  ];

  try {
    const feed = await loadFeed(session, HOME_VIEW_ID);
    blockers.push(...feed.blockers);
    for (const moment of feed.moments.slice(0, 12)) {
      if (moment.authorDid === session.did) continue;
      notices.push({
        id: `moment:${moment.id}`,
        kind: "moment",
        title: moment.author,
        preview: `${moment.author} posted in ${moment.groupName}`,
        createdAt: moment.createdAt,
      });
    }
  } catch (error) {
    blockers.push(
      error instanceof Error ? error.message : "Could not read recent moments.",
    );
  }

  notices.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return { invites, contactRequests, notices, blockers };
}
