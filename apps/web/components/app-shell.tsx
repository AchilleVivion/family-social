"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
  type SubmitEvent,
} from "react";
import { LoginScreen } from "@/components/login-screen";
import { PhoneInstallSettings, PhoneNotificationSettings } from "@/components/phone-settings";
import { usePreferences } from "@/components/preferences";
import { SettingsGear } from "@/components/settings-gear";
import {
  ConversationSettingsModal,
  FeedPlaceholder,
  ListPlaceholder,
  MembersModal,
  MomentCard,
  ModalDialog,
  MomentModal,
  PhotoLightbox,
  ShareMomentModal,
  type OpenMoment,
} from "@/components/moments-ui";
import {
  completeHandleInput,
  displayHandle,
  displayHandlesInText,
  initialsFromHandle,
} from "@/lib/atproto/handle";
import { HOME_VIEW_ID } from "@/lib/family/lexicons";
import { appendMomentComment, applyViewerReaction } from "@/lib/family/reaction-view";
import {
  appendIncomingMessage,
  applyInboxSnapshot,
  applyNoticeSnapshot,
  clearUnread,
  isStaleThreadResponse,
  markMessageStatus,
  mergeServerThread,
  optimisticMessage,
  rememberThread,
  sortConversationsByLastMessage,
  threadNeedsLoad,
  visibleThread,
  type ThreadCache,
  type UnreadCounts,
} from "@/lib/family/messenger-state";
import { initialsFromName } from "@/lib/family/time";
import type {
  ChatMessage,
  ContactRequest,
  Conversation,
  FamilyBootstrap,
  FamilyGroup,
  FamilyInvite,
  FeedResponse,
  GroupKind,
  InboxItem,
  InboxResponse,
  MenuId,
  Moment,
  NoticeItem,
  NotificationsResponse,
  ReadCursors,
  ReadStateResponse,
  ThreadResponse,
} from "@/lib/family/types";
import {
  emptyReadCursors,
  emptyUnreadSummary,
  markChatOpened,
  markNotificationsOpened,
  summarizeUnread,
  type UnreadSummary,
} from "@/lib/family/unread-counts";

type SignedInProfile = {
  did: string;
  handle: string;
};

type PhonePane = "groups" | "moments" | "messages";

type ToastNotice = {
  title: string;
  preview: string;
};

function initialsAvatar(initials: string, tone = "warm") {
  return (
    <span className={`avatar avatar-${tone}`} aria-hidden="true">
      {initials}
    </span>
  );
}

function conversationAvatar(conversation: Conversation) {
  if (conversation.icon) {
    return (
      <span className="avatar avatar-purple" aria-hidden="true">
        {conversation.icon}
      </span>
    );
  }
  if (conversation.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="avatar avatar-photo" src={conversation.avatarUrl} alt="" />
    );
  }
  return initialsAvatar(initialsFromName(displayHandle(conversation.name)), "purple");
}

function paneClass(base: string, active: boolean, extra = "") {
  return `${base} ${active ? "is-phone-active" : ""} ${extra}`.trim();
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

function ShownHandle({ value }: Readonly<{ value: string }>) {
  return displayHandle(value);
}

export function AppShell() {
  const { t } = usePreferences();
  const [sessionStatus, setSessionStatus] = useState<"loading" | "in" | "out">(
    "loading",
  );
  const [profile, setProfile] = useState<SignedInProfile | null>(null);
  const [bootstrap, setBootstrap] = useState<FamilyBootstrap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState(HOME_VIEW_ID);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [menuId, setMenuId] = useState<MenuId>("moments");
  const [phonePane, setPhonePane] = useState<PhonePane>("moments");
  const [feed, setFeed] = useState<Moment[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedActionError, setFeedActionError] = useState<string | null>(null);
  const [feedBlockers, setFeedBlockers] = useState<string[]>([]);
  const [threadCache, setThreadCache] = useState<ThreadCache>({});
  const [threadLoadingChatId, setThreadLoadingChatId] = useState<string | null>(
    null,
  );
  const [unread, setUnread] = useState<UnreadCounts>({});
  const [inboxItems, setInboxItems] = useState<InboxItem[]>([]);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [noticeCount, setNoticeCount] = useState(0);
  const [unreadSummary, setUnreadSummary] = useState<UnreadSummary>(emptyUnreadSummary);
  const [unreadLoading, setUnreadLoading] = useState(true);
  const [readPending, setReadPending] = useState<string | null>(null);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const chatIdRef = useRef<string | null>(null);
  const chatOpenRef = useRef(false);
  const threadRequestRef = useRef(0);
  const inboxPrimedRef = useRef(false);
  const noticesPrimedRef = useRef(false);
  const seenRef = useRef<Record<string, string>>({});
  const seenNoticesRef = useRef<Record<string, true>>({});
  const unreadRef = useRef<UnreadCounts>({});
  const threadCacheRef = useRef<ThreadCache>({});
  const toastTimerRef = useRef<number | null>(null);
  const menuIdRef = useRef<MenuId>("moments");
  const inboxItemsRef = useRef<InboxItem[]>([]);
  const noticesRef = useRef<NoticeItem[]>([]);
  const readCursorsRef = useRef<ReadCursors>(emptyReadCursors());
  const unreadReadyRef = useRef(false);
  const readWriteRef = useRef(0);
  const readPendingRef = useRef<string | null>(null);
  const serverUnreadRef = useRef<UnreadSummary>(emptyUnreadSummary());
  const serverCursorsRef = useRef<ReadCursors>(emptyReadCursors());

  const visible = visibleThread(threadCache, chatId, chatOpen);
  const thread = visible.messages;
  const threadBlockers = visible.blockers;

  const momentsGroups = useMemo(
    () => (bootstrap?.groups ?? []).filter((group) => group.kind === "famileo"),
    [bootstrap],
  );
  const selectedGroup =
    groupId === HOME_VIEW_ID
      ? null
      : momentsGroups.find((group) => group.did === groupId) ?? null;
  const groupName = selectedGroup?.name ?? t("home");
  const lastByChat = useMemo(() => {
    const next: Record<string, string> = {};
    for (const item of inboxItems) next[item.chatId] = item.createdAt;
    for (const [id, cached] of Object.entries(threadCache)) {
      const latest = cached.messages.at(-1)?.createdAt;
      if (latest && (!next[id] || latest > next[id])) next[id] = latest;
    }
    return next;
  }, [inboxItems, threadCache]);
  const conversations = useMemo(
    () => sortConversationsByLastMessage(bootstrap?.conversations ?? [], lastByChat),
    [bootstrap, lastByChat],
  );
  const conversation =
    conversations.find((item) => item.id === chatId) ??
    bootstrap?.conversations.find((item) => item.id === chatId) ??
    null;
  const conversationGroup =
    conversation?.groupDid
      ? (bootstrap?.groups.find((group) => group.did === conversation.groupDid) ?? null)
      : null;

  async function refreshBootstrap() {
    const data = await readJson<FamilyBootstrap>(await fetch("/api/family"));
    setBootstrap(data);
    return data;
  }

  async function refreshFeed(nextGroup = groupId, quiet = false) {
    if (!quiet) setFeedLoading(true);
    try {
      const data = await readJson<FeedResponse>(
        await fetch(`/api/family/feed?group=${encodeURIComponent(nextGroup)}`),
      );
      setFeed(data.moments);
      setFeedBlockers(data.blockers);
    } finally {
      if (!quiet) setFeedLoading(false);
    }
  }

  function writeCache(next: ThreadCache) {
    threadCacheRef.current = next;
    setThreadCache(next);
    publishUnread();
  }

  function threadsFromCache(): Record<string, ChatMessage[]> {
    const next: Record<string, ChatMessage[]> = {};
    for (const [id, thread] of Object.entries(threadCacheRef.current)) {
      next[id] = thread.messages;
    }
    return next;
  }

  function publishUnread() {
    if (!unreadReadyRef.current) return;
    const local = summarizeUnread({
      cursors: readCursorsRef.current,
      notices: noticesRef.current,
      inbox: inboxItemsRef.current,
      threads: threadsFromCache(),
      openChatId: chatIdRef.current,
      chatOpen: chatOpenRef.current,
      notificationsOpen: menuIdRef.current === "notifications",
    });
    const chats: UnreadCounts = { ...local.chats };
    for (const [chatId, count] of Object.entries(serverUnreadRef.current.chats)) {
      if (chatOpenRef.current && chatIdRef.current === chatId) continue;
      const localOpened = readCursorsRef.current.chats[chatId] || readCursorsRef.current.baselineAt;
      const serverOpened =
        serverCursorsRef.current.chats[chatId] || serverCursorsRef.current.baselineAt;
      if (localOpened > serverOpened) continue;
      chats[chatId] = Math.max(chats[chatId] ?? 0, count);
    }
    const messages = Object.values(chats).reduce((sum, count) => sum + count, 0);
    const groupMessages = Object.entries(chats)
      .filter(([chatId]) => chatId.startsWith("group:"))
      .reduce((sum, [, count]) => sum + count, 0);
    const notificationsOpen = menuIdRef.current === "notifications";
    const notificationsMarked =
      readCursorsRef.current.notificationsOpenedAt >
      serverCursorsRef.current.notificationsOpenedAt;
    const notifications = notificationsOpen
      ? 0
      : notificationsMarked
        ? local.notifications
        : Math.max(local.notifications, serverUnreadRef.current.notifications);
    const groupNoticeGuess = Math.max(0, local.groups - Object.entries(local.chats)
      .filter(([chatId]) => chatId.startsWith("group:"))
      .reduce((sum, [, count]) => sum + count, 0));
    const serverGroupNotices = Math.max(
      0,
      serverUnreadRef.current.groups -
        Object.entries(serverUnreadRef.current.chats)
          .filter(([chatId]) => chatId.startsWith("group:"))
          .reduce((sum, [, count]) => sum + count, 0),
    );
    const groupNotices = notificationsOpen
      ? 0
      : notificationsMarked
        ? groupNoticeGuess
        : Math.max(groupNoticeGuess, serverGroupNotices);
    const summary = {
      notifications,
      messages,
      groups: groupNotices + groupMessages,
      chats,
    };
    unreadRef.current = summary.chats;
    setUnread(summary.chats);
    setNoticeCount(summary.notifications);
    setUnreadSummary(summary);
  }

  async function persistRead(target: "notifications" | "chat", chat?: string) {
    const openedAt = new Date().toISOString();
    readCursorsRef.current =
      target === "notifications"
        ? markNotificationsOpened(readCursorsRef.current, openedAt)
        : markChatOpened(readCursorsRef.current, chat ?? "", openedAt);
    publishUnread();
    const writeId = ++readWriteRef.current;
    const pendingKey = target === "notifications" ? "notifications" : chat ?? "chat";
    readPendingRef.current = pendingKey;
    setReadPending(pendingKey);
    try {
      const data = await readJson<ReadStateResponse>(
        await fetch("/api/family/read-state", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            target,
            chat,
            openedAt,
          }),
        }),
      );
      if (writeId !== readWriteRef.current) return;
      readCursorsRef.current = data.cursors;
      serverCursorsRef.current = data.cursors;
      serverUnreadRef.current = data.unread ?? emptyUnreadSummary();
      unreadReadyRef.current = true;
      publishUnread();
    } catch {
      if (writeId !== readWriteRef.current) return;
      readCursorsRef.current = serverCursorsRef.current;
      publishUnread();
    } finally {
      if (writeId === readWriteRef.current) {
        readPendingRef.current = null;
        setReadPending(null);
      }
    }
  }

  function showToast(notice: ToastNotice) {
    setToast(notice);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }

  function applyInbox(items: InboxItem[] | undefined) {
    if (!Array.isArray(items)) return;
    setInboxItems((current) => {
      const byChat = new Map(current.map((item) => [item.chatId, item]));
      for (const item of items) byChat.set(item.chatId, item);
      const next = [...byChat.values()];
      inboxItemsRef.current = next;
      return next;
    });
    const result = applyInboxSnapshot({
      items,
      seen: seenRef.current,
      unread: unreadRef.current,
      primed: inboxPrimedRef.current,
      openChatId: chatIdRef.current,
      chatOpen: chatOpenRef.current,
    });
    seenRef.current = result.seen;
    inboxPrimedRef.current = result.primed;
    if (chatOpenRef.current && chatIdRef.current) {
      const viewing = items.find((item) => item.chatId === chatIdRef.current && !item.mine);
      if (viewing && viewing.createdAt > (readCursorsRef.current.chats[viewing.chatId] || "")) {
        void persistRead("chat", viewing.chatId);
      } else {
        publishUnread();
      }
    } else {
      publishUnread();
    }
    const latest = result.incoming.at(-1);
    if (latest) {
      showToast({
        title: displayHandle(latest.conversationName),
        preview: `${displayHandle(latest.author)}: ${latest.preview}`,
      });
    }
    if (
      chatOpenRef.current &&
      chatIdRef.current &&
      items.some((item) => item.chatId === chatIdRef.current)
    ) {
      const open = items.find((item) => item.chatId === chatIdRef.current);
      const cached = threadCacheRef.current[chatIdRef.current];
      if (open && cached && !cached.messages.some((message) => message.id === open.messageId)) {
        void refreshThread(chatIdRef.current);
      }
    }
  }

  function applyNotices(next: NoticeItem[] | undefined) {
    if (!Array.isArray(next)) return;
    noticesRef.current = next;
    setNotices(next);
    const result = applyNoticeSnapshot({
      ids: next.map((item) => item.id),
      seen: seenNoticesRef.current,
      primed: noticesPrimedRef.current,
    });
    seenNoticesRef.current = result.seen;
    noticesPrimedRef.current = result.primed;
    const latestId = result.incoming.at(-1);
    const latest = next.find((item) => item.id === latestId);
    if (latest) {
      showToast({
        title: latest.title,
        preview:
          latest.kind === "contact-accepted"
            ? t("contactAccepted", { name: latest.title })
            : latest.preview,
      });
    }
    if (menuIdRef.current === "notifications") {
      for (const item of next) seenNoticesRef.current[item.id] = true;
      const newest = next.reduce(
        (latestAt, item) => (item.createdAt > latestAt ? item.createdAt : latestAt),
        readCursorsRef.current.notificationsOpenedAt,
      );
      if (newest > readCursorsRef.current.notificationsOpenedAt) {
        void persistRead("notifications");
        return;
      }
    }
    publishUnread();
  }

  async function refreshNotifications() {
    const data = await readJson<NotificationsResponse>(
      await fetch("/api/family/notifications", { cache: "no-store" }),
    );
    const newlyAccepted = (data.notices ?? []).some(
      (item) =>
        item.kind === "contact-accepted" &&
        noticesPrimedRef.current &&
        !seenNoticesRef.current[item.id],
    );
    applyNotices(data.notices);
    setNotificationsLoading(false);
    if (newlyAccepted) void refreshBootstrap().catch(() => undefined);
    setBootstrap((current) =>
      current
        ? {
            ...current,
            invites: data.invites,
            contactRequests: data.contactRequests,
          }
        : current,
    );
  }

  async function refreshThread(nextChat: string) {
    const requestId = ++threadRequestRef.current;
    if (
      chatOpenRef.current &&
      chatIdRef.current === nextChat &&
      !threadCacheRef.current[nextChat]
    ) {
      setThreadLoadingChatId(nextChat);
    }
    try {
      const data = await readJson<ThreadResponse>(
        await fetch(`/api/family/messages?chat=${encodeURIComponent(nextChat)}`, {
          cache: "no-store",
        }),
      );
      if (
        requestId !== threadRequestRef.current ||
        isStaleThreadResponse(nextChat, chatIdRef.current, chatOpenRef.current)
      ) {
        writeCache(
          rememberThread(threadCacheRef.current, nextChat, {
            messages: mergeServerThread(
              data.messages,
              threadCacheRef.current[nextChat]?.messages ?? [],
            ),
            blockers: data.blockers,
          }),
        );
        return;
      }
      writeCache(
        rememberThread(threadCacheRef.current, nextChat, {
          messages: mergeServerThread(
            data.messages,
            threadCacheRef.current[nextChat]?.messages ?? [],
          ),
          blockers: data.blockers,
        }),
      );
    } finally {
      if (requestId === threadRequestRef.current) setThreadLoadingChatId(null);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session")
      .then(async (response) => {
        const data = (await response.json()) as {
          signedIn?: boolean;
          did?: string;
          handle?: string;
        };
        if (cancelled) return;
        if (data.signedIn && data.did && data.handle) {
          setProfile({ did: data.did, handle: data.handle });
          setFeedLoading(true);
          setSessionStatus("in");
          return;
        }
        setSessionStatus("out");
      })
      .catch(() => {
        if (!cancelled) setSessionStatus("out");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (sessionStatus !== "in") return;
    let cancelled = false;
    fetch("/api/family")
      .then((response) => readJson<FamilyBootstrap>(response))
      .then(async (data) => {
        if (cancelled) return;
        setBootstrap(data);
        const feed = await readJson<FeedResponse>(
          await fetch(`/api/family/feed?group=${encodeURIComponent(HOME_VIEW_ID)}`),
        );
        if (cancelled) return;
        setFeed(feed.moments);
        setFeedBlockers(feed.blockers);
        setFeedLoading(false);
        await refreshNotifications().catch(() => setNotificationsLoading(false));
        try {
          const readState = await readJson<ReadStateResponse>(
            await fetch("/api/family/read-state", { cache: "no-store" }),
          );
          if (cancelled) return;
          readCursorsRef.current = readState.cursors;
          serverCursorsRef.current = readState.cursors;
          serverUnreadRef.current = readState.unread ?? emptyUnreadSummary();
          unreadReadyRef.current = true;
          setUnreadLoading(false);
          publishUnread();
        } catch {
          if (cancelled) return;
          readCursorsRef.current = emptyReadCursors(new Date().toISOString());
          unreadReadyRef.current = true;
          setUnreadLoading(false);
          publishUnread();
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : t("loadFamilyFailed"));
          setFeedLoading(false);
          setNotificationsLoading(false);
          setUnreadLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // Initial family load is tied to sign-in, not later translation changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStatus]);

  useEffect(() => {
    const node = messageListRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [chatId, thread.length, phonePane, chatOpen]);

  useEffect(() => {
    if (sessionStatus !== "in") return;
    let cancelled = false;
    let source: EventSource | null = null;
    let pollTimer: number | null = null;
    let noticeTimer: number | null = null;

    async function pollInbox() {
      try {
        const data = await readJson<InboxResponse>(
          await fetch("/api/family/messages/inbox"),
        );
        if (!cancelled) applyInbox(data.items);
      } catch {
        // Live updates retry on the next poll or EventSource reconnect.
      }
    }

    async function pollNotices() {
      try {
        if (!cancelled) await refreshNotifications();
      } catch {
        // Notification polling retries on the next interval.
      }
    }

    function startPoll() {
      if (pollTimer != null) return;
      void pollInbox();
      pollTimer = window.setInterval(() => void pollInbox(), 2500);
    }

    noticeTimer = window.setInterval(() => void pollNotices(), 4000);
    const readTimer = window.setInterval(() => {
      void fetch("/api/family/read-state", { cache: "no-store" })
        .then((response) => readJson<ReadStateResponse>(response))
        .then((data) => {
          if (cancelled || readPendingRef.current) return;
          readCursorsRef.current = data.cursors;
          serverCursorsRef.current = data.cursors;
          serverUnreadRef.current = data.unread ?? emptyUnreadSummary();
          unreadReadyRef.current = true;
          setUnreadLoading(false);
          publishUnread();
        })
        .catch(() => undefined);
    }, 5000);

    try {
      source = new EventSource("/api/family/messages/live");
      source.addEventListener("hello", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as InboxResponse;
        if (!cancelled) applyInbox(data.items);
      });
      source.addEventListener("message", (event) => {
        const item = JSON.parse((event as MessageEvent).data) as InboxItem;
        if (!cancelled) applyInbox([item]);
      });
      source.onerror = () => {
        source?.close();
        source = null;
        if (!cancelled) startPoll();
      };
    } catch {
      startPoll();
    }

    return () => {
      cancelled = true;
      source?.close();
      if (pollTimer != null) window.clearInterval(pollTimer);
      if (noticeTimer != null) window.clearInterval(noticeTimer);
      window.clearInterval(readTimer);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
    // applyInbox reads refs so the live subscription can stay mounted for the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStatus]);

  function selectGroup(next: string) {
    setGroupId(next);
    setMenuId("moments");
    menuIdRef.current = "moments";
    setPhonePane("moments");
    setFeedActionError(null);
    feedRef.current?.scrollTo({ top: 0 });
    void refreshFeed(next).catch((error: unknown) => {
      setFeed([]);
      setFeedBlockers([
        error instanceof Error ? error.message : t("loadFeedFailed"),
      ]);
    });
  }

  async function reactToMoment(moment: Moment, emoji: string | null) {
    const previous = moment;
    setFeedActionError(null);
    setFeed((current) =>
      current.map((item) => (item.id === moment.id ? applyViewerReaction(item, emoji) : item)),
    );
    try {
      await readJson(
        await fetch("/api/family/reaction", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            group: moment.groupDid,
            moment: moment.id,
            emoji: emoji ?? undefined,
          }),
        }),
      );
    } catch (error) {
      setFeed((current) =>
        current.map((item) => (item.id === previous.id ? previous : item)),
      );
      setFeedActionError(
        error instanceof Error ? error.message : t("saveReactionFailed"),
      );
      return;
    }
    try {
      await refreshFeed(groupId, true);
    } catch {
      // Keep the optimistic reaction if the follow-up read fails.
    }
  }

  async function commentOnOpenMoment(moment: Moment, text: string) {
    const pendingId = `pending-${moment.id}-${text}`;
    setFeed((current) =>
      current.map((item) =>
        item.id === moment.id
          ? appendMomentComment(item, {
              id: pendingId,
              author: profile?.handle ?? t("you"),
              authorDid: profile?.did ?? "",
              text,
              when: t("justNow"),
              createdAt: new Date().toISOString(),
            })
          : item,
      ),
    );
    try {
      await readJson(
        await fetch("/api/family/comment", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ group: moment.groupDid, moment: moment.id, text }),
        }),
      );
    } catch (error) {
      setFeed((current) =>
        current.map((item) =>
          item.id === moment.id
            ? { ...item, comments: item.comments.filter((comment) => comment.id !== pendingId) }
            : item,
        ),
      );
      throw error;
    }
    try {
      await refreshFeed(groupId, true);
    } catch {
      // Keep the optimistic comment if the follow-up read fails.
    }
  }

  function selectChat(next: string) {
    chatIdRef.current = next;
    chatOpenRef.current = true;
    setChatId(next);
    setChatOpen(true);
    setPhonePane("messages");
    setDraft("");
    setThreadLoadingChatId(threadCacheRef.current[next] ? null : next);
    unreadRef.current = clearUnread(unreadRef.current, next);
    setUnread(unreadRef.current);
    void persistRead("chat", next);
    void refreshThread(next).catch((error: unknown) => {
      if (isStaleThreadResponse(next, chatIdRef.current, chatOpenRef.current)) return;
      writeCache(
        rememberThread(threadCacheRef.current, next, {
          messages: threadCacheRef.current[next]?.messages ?? [],
          blockers: [
            error instanceof Error ? error.message : t("loadChatFailed"),
          ],
        }),
      );
      setThreadLoadingChatId(null);
    });
  }

  function closeChat() {
    const closing = chatOpenRef.current ? chatIdRef.current : null;
    chatOpenRef.current = false;
    setChatOpen(false);
    setThreadLoadingChatId(null);
    if (closing) void persistRead("chat", closing);
    else publishUnread();
  }

  function openMenu(next: MenuId) {
    setMenuId(next);
    menuIdRef.current = next;
    setPhonePane("moments");
    if (next === "notifications") {
      for (const item of notices) seenNoticesRef.current[item.id] = true;
      setNoticeCount(0);
      void persistRead("notifications");
    } else {
      publishUnread();
    }
  }

  function dropGroupFromLists(groupDid: string) {
    setBootstrap((current) =>
      current
        ? {
            ...current,
            groups: current.groups.filter((group) => group.did !== groupDid),
            conversations: current.conversations.filter(
              (item) => item.groupDid !== groupDid,
            ),
          }
        : current,
    );
  }

  function dropContactFromLists(did: string) {
    setBootstrap((current) =>
      current
        ? {
            ...current,
            conversations: current.conversations.filter((item) => item.did !== did),
          }
        : current,
    );
  }

  function patchConversation(chat: string, next: { name: string; icon?: string }) {
    setBootstrap((current) => {
      if (!current) return current;
      return {
        ...current,
        conversations: current.conversations.map((item) =>
          item.id === chat ? { ...item, name: next.name, icon: next.icon } : item,
        ),
        groups: current.groups.map((group) =>
          chat === `group:${group.did}` ? { ...group, name: next.name } : group,
        ),
      };
    });
  }

  async function deliverMessage(targetChat: string, localId: string, text: string) {
    const current = threadCacheRef.current[targetChat] ?? { messages: [], blockers: [] };
    writeCache(
      rememberThread(threadCacheRef.current, targetChat, {
        ...current,
        messages: markMessageStatus(current.messages, localId, "sending"),
      }),
    );
    try {
      const written = await readJson<{ uri?: string }>(
        await fetch("/api/family/messages", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat: targetChat, text }),
        }),
      );
      const after = threadCacheRef.current[targetChat] ?? current;
      writeCache(
        rememberThread(threadCacheRef.current, targetChat, {
          ...after,
          messages: markMessageStatus(
            after.messages,
            localId,
            "sent",
            written.uri,
          ),
        }),
      );
      await refreshThread(targetChat);
    } catch {
      const after = threadCacheRef.current[targetChat] ?? current;
      writeCache(
        rememberThread(threadCacheRef.current, targetChat, {
          ...after,
          messages: markMessageStatus(after.messages, localId, "failed"),
        }),
      );
    }
  }

  async function sendMessage(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatId || !profile) return;
    const text = draft.trim();
    if (!text) return;
    const localId = `local-${Date.now()}`;
    const pending = optimisticMessage({
      localId,
      chatId,
      author: profile.handle,
      authorDid: profile.did,
      text,
    });
    const current = threadCacheRef.current[chatId] ?? { messages: [], blockers: [] };
    writeCache(
      rememberThread(threadCacheRef.current, chatId, {
        ...current,
        messages: appendIncomingMessage(current, pending).messages,
      }),
    );
    setInboxItems((items) => {
      const others = items.filter((item) => item.chatId !== chatId);
      return [
        ...others,
        {
          chatId,
          conversationName: conversation?.name ?? chatId,
          messageId: localId,
          author: profile.handle,
          preview: text,
          createdAt: pending.createdAt ?? new Date().toISOString(),
          mine: true,
        },
      ];
    });
    setDraft("");
    await deliverMessage(chatId, localId, text);
  }

  function retryMessage(message: ChatMessage) {
    if (!chatId) return;
    void deliverMessage(chatId, message.id, message.text);
  }

  if (sessionStatus === "loading") {
    return (
      <main className="login-screen">
        <p className="muted">{t("checkingSignIn")}</p>
      </main>
    );
  }

  if (sessionStatus === "out" || !profile) {
    return (
      <Suspense fallback={<main className="login-screen">{t("loadingSignIn")}</main>}>
        <LoginScreen />
      </Suspense>
    );
  }

  const phoneTitle =
    phonePane === "messages"
      ? chatOpen
        ? conversation?.name ?? t("messages")
        : t("messages")
      : phonePane === "groups"
        ? "FamilySocial"
        : menuId === "moments"
          ? groupName
          : t(menuId);

  return (
    <div className="app-shell">
      <header className="phone-topbar">
        <p className="brand-kicker">FamilySocial</p>
        <h1 className="phone-title">
          {phonePane === "messages" && chatOpen ? (
            <ShownHandle value={phoneTitle} />
          ) : (
            phoneTitle
          )}
        </h1>
      </header>

      {toast ? (
        <div className="message-toast" role="status" data-testid="message-toast">
          <strong>{toast.title}</strong>
          <p>{toast.preview}</p>
        </div>
      ) : null}

      <div className="app-panes">
        <LeftPane
          phonePane={phonePane}
          menuId={menuId}
          groupId={groupId}
          profile={profile}
          groups={momentsGroups}
          bootstrap={bootstrap}
          loadError={loadError}
          noticeCount={noticeCount}
          unreadLoading={unreadLoading}
          readPending={readPending}
          leftScrollRef={leftScrollRef}
          onOpenMenu={openMenu}
          onSelectGroup={selectGroup}
          onCreated={async () => {
            await refreshBootstrap();
          }}
          onSignedOut={() => {
            setProfile(null);
            setSessionStatus("out");
          }}
        />
        <CenterPane
          phonePane={phonePane}
          menuId={menuId}
          groupName={groupName}
          selectedGroup={selectedGroup}
          memberCount={selectedGroup?.memberCount ?? momentsGroups.reduce((sum, group) => sum + group.memberCount, 0)}
          feed={feed}
          feedLoading={feedLoading}
          feedActionError={feedActionError}
          blockers={[loadError, ...(bootstrap?.blockers ?? []), ...feedBlockers].filter(
            (item): item is string => Boolean(item),
          )}
          feedRef={feedRef}
          profile={profile}
          contacts={conversations}
          invites={bootstrap?.invites ?? []}
          contactRequests={bootstrap?.contactRequests ?? []}
          notices={notices}
          notifications={feed.slice(0, 8)}
          notificationsLoading={notificationsLoading || feedLoading}
          onRefreshFeed={() => refreshFeed(groupId)}
          onReact={reactToMoment}
          onComment={commentOnOpenMoment}
          onAcceptedInvite={async () => {
            await refreshBootstrap();
            await refreshFeed(groupId);
            await refreshNotifications();
          }}
          onOptimisticAccept={(groupDid) => {
            const request = bootstrap?.contactRequests.find(
              (item) => contactRequestKey(item) === groupDid,
            );
            if (!request?.did) return;
            setBootstrap((current) => {
              if (!current) return current;
              if (current.conversations.some((item) => item.did === request.did)) {
                return current;
              }
              return {
                ...current,
                conversations: [
                  {
                    id: `contact:${request.did}`,
                    kind: "contact",
                    name: request.name,
                    handle: request.handle,
                    did: request.did,
                  },
                  ...current.conversations,
                ],
              };
            });
          }}
          onRestoreLists={() => {
            void refreshBootstrap();
          }}
          onMembersChanged={() => {
            void refreshBootstrap();
          }}
          onRemovedGroup={async (removedDid) => {
            if (groupId === removedDid) selectGroup(HOME_VIEW_ID);
            if (chatId === `group:${removedDid}`) closeChat();
            await refreshBootstrap();
            await refreshFeed(groupId === removedDid ? HOME_VIEW_ID : groupId);
          }}
          onOptimisticLeave={(leftDid) => {
            dropGroupFromLists(leftDid);
            if (groupId === leftDid) selectGroup(HOME_VIEW_ID);
            if (chatId === `group:${leftDid}`) closeChat();
          }}
        />
        <MessagesPane
          phonePane={phonePane}
          chatOpen={chatOpen}
          chatId={chatId}
          conversation={conversation}
          conversationGroup={conversationGroup}
          conversations={conversations}
          thread={thread}
          blockers={threadBlockers}
          loading={threadNeedsLoad(
            threadCache,
            chatId,
            chatOpen,
            threadLoadingChatId,
          )}
          unread={unread}
          readPending={readPending}
          draft={draft}
          messageListRef={messageListRef}
          bootstrap={bootstrap}
          profile={profile}
          conversationsLoading={!bootstrap && !loadError}
          onSelectChat={selectChat}
          onCloseChat={closeChat}
          onDraftChange={setDraft}
          onSend={sendMessage}
          onRetry={retryMessage}
          onCreated={async () => {
            await refreshBootstrap();
          }}
          onConversationSaved={async (next) => {
            if (!chatId) return;
            patchConversation(chatId, next);
            try {
              await refreshBootstrap();
            } catch {
              // Keep the optimistic conversation name if the follow-up read fails.
            }
          }}
          onRemovedGroup={async (removedDid) => {
            closeChat();
            if (groupId === removedDid) selectGroup(HOME_VIEW_ID);
            await refreshBootstrap();
          }}
          onLeftGroup={async (leftDid) => {
            closeChat();
            if (groupId === leftDid) selectGroup(HOME_VIEW_ID);
            await refreshBootstrap();
          }}
          onOptimisticLeave={(leftDid) => {
            dropGroupFromLists(leftDid);
            if (groupId === leftDid) selectGroup(HOME_VIEW_ID);
          }}
          onRemovedContact={async () => {
            closeChat();
            await refreshBootstrap();
          }}
          onOptimisticRemoveContact={(did) => {
            dropContactFromLists(did);
          }}
          onRestoreLists={() => {
            void refreshBootstrap();
          }}
        />
      </div>

      <PhoneTabs
        phonePane={phonePane}
        groupsCount={unreadSummary.groups}
        messagesCount={unreadSummary.messages}
        unreadLoading={unreadLoading}
        readPending={readPending}
        onGroups={() => setPhonePane("groups")}
        onMoments={() => {
          setPhonePane("moments");
          setMenuId("moments");
          menuIdRef.current = "moments";
        }}
        onMessages={() => {
          setPhonePane("messages");
          closeChat();
        }}
      />
    </div>
  );
}

function LeftPane({
  phonePane,
  menuId,
  groupId,
  profile,
  groups,
  bootstrap,
  loadError,
  noticeCount,
  unreadLoading,
  readPending,
  leftScrollRef,
  onOpenMenu,
  onSelectGroup,
  onCreated,
  onSignedOut,
}: Readonly<{
  phonePane: PhonePane;
  menuId: MenuId;
  groupId: string;
  profile: SignedInProfile;
  groups: FamilyGroup[];
  bootstrap: FamilyBootstrap | null;
  loadError: string | null;
  noticeCount: number;
  unreadLoading: boolean;
  readPending: string | null;
  leftScrollRef: RefObject<HTMLDivElement | null>;
  onOpenMenu: (next: MenuId) => void;
  onSelectGroup: (next: string) => void;
  onCreated: () => Promise<void>;
  onSignedOut: () => void;
}>) {
  const { t } = usePreferences();
  const [createOpen, setCreateOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const groupSelected = menuId === "moments";

  async function signOut() {
    setSigningOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    onSignedOut();
  }

  const menuItems: { id: MenuId; label: string }[] = [
    { id: "profile", label: t("profile") },
    { id: "settings", label: t("settings") },
    { id: "notifications", label: t("notifications") },
  ];

  return (
    <aside
      className={paneClass("pane pane-left", phonePane === "groups")}
      aria-label={t("menuAndGroups")}
    >
      <div className="pane-scroll" ref={leftScrollRef}>
        <div className="brand-block">
          <h1>FamilySocial</h1>
          <p className="signed-in">
            {initialsAvatar(initialsFromHandle(profile.handle))}
            <span>
              <strong>@{displayHandle(profile.handle)}</strong>
              <small>{t("signedInAtmosphere")}</small>
            </span>
          </p>
          <button
            type="button"
            className="sign-out"
            disabled={signingOut}
            onClick={() => void signOut()}
          >
            {signingOut ? t("loading") : t("signOut")}
          </button>
        </div>

        <nav className="menu-nav" aria-label={t("appMenu")}>
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`menu-item ${menuId === item.id ? "is-selected" : ""}`}
              aria-current={menuId === item.id ? "page" : undefined}
              onClick={() => onOpenMenu(item.id)}
              aria-busy={item.id === "notifications" && readPending === "notifications"}
            >
              <span>{item.label}</span>
              {item.id === "notifications" && unreadLoading ? (
                <span
                  className="unread-count is-loading"
                  data-testid="notifications-count-loading"
                  aria-label={t("loadingUnread")}
                >
                  …
                </span>
              ) : null}
              {item.id === "notifications" && !unreadLoading && noticeCount > 0 ? (
                <span
                  className={`unread-count ${readPending === "notifications" ? "is-pending" : ""}`}
                  data-testid="notifications-count"
                >
                  {noticeCount}
                </span>
              ) : null}
              {item.id === "notifications" && readPending === "notifications" ? (
                <span className="sr-only">{t("markingRead")}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <section className="group-list" aria-labelledby="groups-heading">
          <div className="list-heading">
            <h2 id="groups-heading">{t("yourGroups")}</h2>
            <button
              type="button"
              className="create-plus"
              aria-label={t("createMomentsGroup")}
              data-testid="create-moments-group"
              onClick={() => setCreateOpen(true)}
            >
              +
            </button>
          </div>
          {loadError ? <p className="login-error">{loadError}</p> : null}
          {!bootstrap && !loadError ? <ListPlaceholder label={t("loadingGroups")} /> : null}
          <button
            type="button"
            className={`group-item ${groupSelected && groupId === HOME_VIEW_ID ? "is-selected" : ""}`}
            aria-pressed={groupSelected && groupId === HOME_VIEW_ID}
            onClick={() => onSelectGroup(HOME_VIEW_ID)}
          >
            <span className="group-name">{t("home")}</span>
            <span className="muted">{t("homeMoments")}</span>
          </button>
          {groups.map((item) => (
            <button
              key={item.did}
              type="button"
              className={`group-item ${groupSelected && groupId === item.did ? "is-selected" : ""}`}
              aria-pressed={groupSelected && groupId === item.did}
              onClick={() => onSelectGroup(item.did)}
            >
              <span className="group-name">{item.name}</span>
              <span className="muted">
                {t("membersCount", { count: item.memberCount })} · {displayHandle(item.handle)}
              </span>
            </button>
          ))}
        </section>
      </div>
      {createOpen ? (
        <CreateGroupModal
          kind="famileo"
          bootstrap={bootstrap}
          onClose={() => setCreateOpen(false)}
          onCreated={onCreated}
        />
      ) : null}
    </aside>
  );
}

function CreateGroupModal({
  kind,
  bootstrap,
  onClose,
  onCreated,
}: Readonly<{
  kind: GroupKind;
  bootstrap: FamilyBootstrap | null;
  onClose: () => void;
  onCreated: () => Promise<void>;
}>) {
  const { t } = usePreferences();
  const [displayName, setDisplayName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [contactHandle, setContactHandle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [contactStatus, setContactStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [contactPending, setContactPending] = useState(false);
  const moments = kind === "famileo";
  const headingId = moments ? "create-moments-heading" : "create-messages-heading";
  const title = moments ? t("createMomentsGroup") : t("createMessagesGroup");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await readJson<{ blockers?: string[] }>(
        await fetch("/api/family/groups", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            displayName,
            kind,
            inviteCode: bootstrap?.inviteCodeRequired ? inviteCode : undefined,
          }),
        }),
      );
      await onCreated();
      if (result.blockers?.length) {
        setError(result.blockers.join(" "));
        return;
      }
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : t("couldNotCreateGroup"),
      );
    } finally {
      setPending(false);
    }
  }

  async function requestContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = contactHandle;
    const handle = completeHandleInput(typed);
    setContactPending(true);
    setError(null);
    setContactStatus(t("requestSendingTo", { name: displayHandle(handle) }));
    setContactHandle("");
    try {
      await readJson(
        await fetch("/api/family/contacts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ handle }),
        }),
      );
      setContactStatus(t("requestSent"));
      void onCreated().catch(() => undefined);
    } catch (requestError) {
      setContactStatus(null);
      setContactHandle(typed);
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("couldNotRequestContact"),
      );
    } finally {
      setContactPending(false);
    }
  }

  return (
    <ModalDialog
      className="modal-card"
      labelledBy={headingId}
      onClose={onClose}
      testId="create-group-modal"
    >
      <form className="share-form" onSubmit={(event) => void onSubmit(event)}>
        <header className="modal-head">
          <h2 id={headingId}>{title}</h2>
          <button type="button" className="modal-close" onClick={onClose}>
            {t("close")}
          </button>
        </header>
        <p className="muted">
          {moments ? t("momentsGroupHelp") : t("messagesGroupHelp")}
        </p>
        {bootstrap && !bootstrap.canCreateGroup ? (
          <p className="muted">{t("foundersHelp")}</p>
        ) : null}
        {error ? (
          <p className="login-error" data-testid="create-group-error">
            {error}
          </p>
        ) : null}
        <label>
          {t("name")}
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
        </label>
        {bootstrap?.inviteCodeRequired ? (
          <label>
            {t("inviteCode")}
            <input
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value)}
              placeholder={t("inviteCodePlaceholder")}
            />
          </label>
        ) : null}
        <button type="submit" disabled={pending}>
          {pending ? t("creating") : t("createGroup")}
        </button>
      </form>
      {!moments ? (
        <form className="share-form contact-request-form" onSubmit={(event) => void requestContact(event)}>
          <h3>{t("requestContact")}</h3>
          <p className="muted">{t("requestContactHelp")}</p>
          <label>
            {t("blueskyHandle")}
            <input
              value={contactHandle}
              onChange={(event) => setContactHandle(event.target.value)}
              placeholder="name"
            />
          </label>
          {contactStatus ? (
            <p className="muted" role="status" data-testid="contact-request-status">
              {contactStatus}
            </p>
          ) : null}
          <button type="submit" disabled={contactPending || !contactHandle.trim()}>
            {contactPending ? t("requesting") : t("sendRequest")}
          </button>
        </form>
      ) : null}
    </ModalDialog>
  );
}

function CenterPane({
  phonePane,
  menuId,
  groupName,
  selectedGroup,
  memberCount,
  feed,
  feedLoading,
  feedActionError,
  blockers,
  feedRef,
  profile,
  contacts,
  invites,
  contactRequests,
  notices,
  notifications,
  notificationsLoading,
  onRefreshFeed,
  onReact,
  onComment,
  onAcceptedInvite,
  onOptimisticAccept,
  onRestoreLists,
  onMembersChanged,
  onRemovedGroup,
  onOptimisticLeave,
}: Readonly<{
  phonePane: PhonePane;
  menuId: MenuId;
  groupName: string;
  selectedGroup: FamilyGroup | null;
  memberCount: number;
  feed: Moment[];
  feedLoading: boolean;
  feedActionError: string | null;
  blockers: string[];
  feedRef: RefObject<HTMLDivElement | null>;
  profile: SignedInProfile;
  contacts: Conversation[];
  invites: FamilyInvite[];
  contactRequests: ContactRequest[];
  notices: NoticeItem[];
  notifications: Moment[];
  notificationsLoading: boolean;
  onRefreshFeed: () => Promise<void>;
  onReact: (moment: Moment, emoji: string | null) => Promise<void>;
  onComment: (moment: Moment, text: string) => Promise<void>;
  onAcceptedInvite: () => Promise<void>;
  onOptimisticAccept: (groupDid: string) => void;
  onRestoreLists: () => void;
  onMembersChanged: () => void;
  onRemovedGroup: (groupDid: string) => Promise<void>;
  onOptimisticLeave: (groupDid: string) => void;
}>) {
  const { t } = usePreferences();
  const [membersOpen, setMembersOpen] = useState(false);
  const [memberCountByGroup, setMemberCountByGroup] = useState<Record<string, number>>({});
  const shownMemberCount = selectedGroup
    ? (memberCountByGroup[selectedGroup.did] ?? memberCount)
    : memberCount;
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTarget, setSettingsTarget] = useState<{
    group: FamilyGroup;
    conversation: Conversation;
  } | null>(null);
  const [openMoment, setOpenMoment] = useState<OpenMoment | null>(null);
  const [photo, setPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const liveItem = openMoment
    ? feed.find((item) => item.id === openMoment.moment.id)
    : undefined;
  const liveMoment = openMoment
    ? { ...openMoment, moment: liveItem ?? openMoment.moment }
    : null;
  const selectedConversation = selectedGroup
    ? contacts.find((item) => item.groupDid === selectedGroup.did) ?? {
        id: `group:${selectedGroup.did}`,
        kind: "famileo-group" as const,
        name: selectedGroup.name,
        groupDid: selectedGroup.did,
        avatarUrl: selectedGroup.avatarUrl,
        viewerIsAdmin: selectedGroup.viewerIsAdmin,
      }
    : null;

  async function refreshNow() {
    setRefreshing(true);
    try {
      await onRefreshFeed();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <main className={paneClass("pane pane-center", phonePane === "moments")}>
      <div className="center-head">
        <div className="center-head-title">
          <button
            type="button"
            className={`refresh-feed ${refreshing ? "is-pending" : ""}`}
            aria-label={t("refreshFeed")}
            aria-busy={refreshing}
            onClick={() => void refreshNow()}
            disabled={refreshing}
          >
            {refreshing ? "…" : "↻"}
          </button>
          <div>
            <p className="brand-kicker">{t("moments")}</p>
            <h2>{menuId === "moments" ? groupName : t(menuId)}</h2>
          </div>
        </div>
        {menuId === "moments" && selectedGroup ? (
          <div className="center-head-actions">
            <button
              type="button"
              className="member-count"
              onClick={() => setMembersOpen(true)}
            >
              {t("membersCount", { count: shownMemberCount })}
            </button>
            {selectedGroup ? (
              <button
                type="button"
                className="cog-button"
                aria-label={t("conversationSettings")}
                data-testid="moments-group-settings"
                onClick={() => {
                  if (!selectedGroup || !selectedConversation) return;
                  setSettingsTarget({
                    group: selectedGroup,
                    conversation: selectedConversation,
                  });
                  setSettingsOpen(true);
                }}
              >
                <SettingsGear />
              </button>
            ) : null}
          </div>
        ) : menuId === "moments" ? (
          <p className="muted">{t("allMomentsGroups")}</p>
        ) : null}
      </div>

      <div className="pane-scroll" ref={feedRef} data-testid="moments-feed">
        {menuId === "moments" ? (
          <>
            {blockers.map((blocker) => (
              <p key={blocker} className="login-error">
                {blocker}
              </p>
            ))}
            {feedActionError ? <p className="login-error">{feedActionError}</p> : null}
            {selectedGroup ? (
              <button
                type="button"
                className="share-moment-button"
                onClick={() => setShareOpen(true)}
              >
                {t("shareMoment")}
              </button>
            ) : null}
            {feedLoading ? <FeedPlaceholder /> : null}
            {!feedLoading && feed.length === 0 ? (
              <p className="muted">{t("noMoments")}</p>
            ) : null}
            {!feedLoading
              ? feed.map((moment) => (
                  <MomentCard
                    key={moment.id}
                    moment={moment}
                    showGroup={!selectedGroup}
                    onOpen={(focusComment) => setOpenMoment({ moment, focusComment })}
                    onOpenPhoto={(src, alt) => setPhoto({ src, alt })}
                    onReact={(emoji) => void onReact(moment, emoji)}
                  />
                ))
              : null}
          </>
        ) : (
          <div className="desktop-menu-detail">
            <CenterContent
              menuId={menuId}
              groupName={groupName}
              profile={profile}
              notifications={notifications}
              notificationsLoading={notificationsLoading}
              invites={invites}
              contactRequests={contactRequests}
              notices={notices}
              onAcceptedInvite={onAcceptedInvite}
              onOptimisticAccept={onOptimisticAccept}
              onRestoreLists={onRestoreLists}
            />
          </div>
        )}
      </div>
      {membersOpen && selectedGroup ? (
        <MembersModal
          group={selectedGroup}
          contacts={contacts}
          viewerDid={profile.did}
          onClose={() => setMembersOpen(false)}
          onMemberCount={(count) => {
            setMemberCountByGroup((current) => ({
              ...current,
              [selectedGroup.did]: count,
            }));
          }}
          onRemoved={() => {
            onMembersChanged();
          }}
        />
      ) : null}
      {settingsOpen && settingsTarget ? (
        <ConversationSettingsModal
          conversation={settingsTarget.conversation}
          group={settingsTarget.group}
          contacts={contacts}
          viewerDid={profile.did}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsTarget(null);
          }}
          onSaved={() => onMembersChanged()}
          onRemovedGroup={() => onRemovedGroup(settingsTarget.group.did)}
          onLeftGroup={() => onRemovedGroup(settingsTarget.group.did)}
          onOptimisticLeave={() => onOptimisticLeave(settingsTarget.group.did)}
          onRestoreLists={onRestoreLists}
          onMembersChanged={onMembersChanged}
        />
      ) : null}
      {shareOpen && selectedGroup ? (
        <ShareMomentModal
          group={selectedGroup}
          onClose={() => setShareOpen(false)}
          onShared={() => onRefreshFeed()}
        />
      ) : null}
      {liveMoment ? (
        <MomentModal
          moment={liveMoment.moment}
          focusComment={liveMoment.focusComment}
          onClose={() => setOpenMoment(null)}
          onComment={(text) => onComment(liveMoment.moment, text)}
          onOpenPhoto={(src, alt) => setPhoto({ src, alt })}
        />
      ) : null}
      {photo ? (
        <PhotoLightbox src={photo.src} alt={photo.alt} onClose={() => setPhoto(null)} />
      ) : null}
    </main>
  );
}

function MessagesPane({
  phonePane,
  chatOpen,
  chatId,
  conversation,
  conversationGroup,
  conversations,
  thread,
  blockers,
  loading,
  unread,
  readPending,
  draft,
  messageListRef,
  bootstrap,
  profile,
  conversationsLoading,
  onSelectChat,
  onCloseChat,
  onDraftChange,
  onSend,
  onRetry,
  onCreated,
  onConversationSaved,
  onRemovedGroup,
  onLeftGroup,
  onRemovedContact,
  onOptimisticLeave,
  onOptimisticRemoveContact,
  onRestoreLists,
}: Readonly<{
  phonePane: PhonePane;
  chatOpen: boolean;
  chatId: string | null;
  conversation: Conversation | null;
  conversationGroup: FamilyGroup | null;
  conversations: Conversation[];
  thread: ChatMessage[];
  blockers: string[];
  loading: boolean;
  unread: UnreadCounts;
  readPending: string | null;
  draft: string;
  messageListRef: RefObject<HTMLDivElement | null>;
  bootstrap: FamilyBootstrap | null;
  profile: SignedInProfile;
  conversationsLoading: boolean;
  onSelectChat: (next: string) => void;
  onCloseChat: () => void;
  onDraftChange: (value: string) => void;
  onSend: (event: SubmitEvent<HTMLFormElement>) => void;
  onRetry: (message: ChatMessage) => void;
  onCreated: () => Promise<void>;
  onConversationSaved: (next: { name: string; icon?: string }) => Promise<void>;
  onRemovedGroup: (groupDid: string) => Promise<void>;
  onLeftGroup: (groupDid: string) => Promise<void>;
  onRemovedContact: () => Promise<void>;
  onOptimisticLeave: (groupDid: string) => void;
  onOptimisticRemoveContact: (did: string) => void;
  onRestoreLists: () => void;
}>) {
  const { t } = usePreferences();
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsConversation, setSettingsConversation] = useState<Conversation | null>(
    null,
  );
  const [settingsGroup, setSettingsGroup] = useState<FamilyGroup | null>(null);
  const [sending, setSending] = useState(false);

  function kindLabel(kind: Conversation["kind"]) {
    if (kind === "famileo-group") return t("momentsGroupChat");
    if (kind === "messenger-group") return t("messagesGroup");
    return t("contact");
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    setSending(true);
    try {
      await onSend(event);
    } finally {
      setSending(false);
    }
  }

  return (
    <aside
      className={paneClass(
        "pane pane-right",
        phonePane === "messages",
        chatOpen ? "is-chat-open" : "",
      )}
      aria-label={t("messages")}
    >
      <div className="messenger-shell">
        <section className="chat-directory" aria-labelledby="chats-heading">
          <div className="center-head">
            <div>
              <p className="brand-kicker">{t("messages")}</p>
              <h2 id="chats-heading">{t("chats")}</h2>
            </div>
            <button
              type="button"
              className="create-plus"
              aria-label={t("createMessagesGroup")}
              data-testid="create-messenger-group"
              onClick={() => setCreateOpen(true)}
            >
              +
            </button>
          </div>
          <div className="chat-list" data-testid="chat-list">
            {conversationsLoading ? <ListPlaceholder label={t("loading")} /> : null}
            {!conversationsLoading && conversations.length === 0 ? (
              <p className="muted">{t("noChats")}</p>
            ) : null}
            {conversations.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chat-item ${chatId === item.id ? "is-selected" : ""}`}
                aria-pressed={chatId === item.id}
                onClick={() => onSelectChat(item.id)}
                aria-busy={readPending === item.id}
              >
                {conversationAvatar(item)}
                <span className="chat-item-copy">
                  <span className="group-name">{displayHandle(item.name)}</span>
                  <span className="muted">{kindLabel(item.kind)}</span>
                </span>
                {unread[item.id] ? (
                  <span
                    className={`unread-count ${readPending === item.id ? "is-pending" : ""}`}
                    data-testid={`unread-${item.id}`}
                  >
                    {unread[item.id]}
                  </span>
                ) : null}
                {readPending === item.id ? (
                  <span className="sr-only">{t("markingRead")}</span>
                ) : null}
              </button>
            ))}
          </div>
        </section>

        <section
          className="chat-thread"
          aria-label={`${displayHandle(conversation?.name ?? t("chat"))} thread`}
        >
          <div className="center-head chat-thread-head">
            <button
              type="button"
              className="chat-back"
              onClick={onCloseChat}
              aria-label={t("backToChats")}
            >
              <span aria-hidden="true">←</span>
            </button>
            <div>
              <p className="brand-kicker">
                {conversation ? kindLabel(conversation.kind) : t("chat")}
              </p>
              <h2>{displayHandle(conversation?.name ?? t("messages"))}</h2>
            </div>
            {conversation ? (
              <button
                type="button"
                className="cog-button"
                aria-label={t("conversationSettings")}
                data-testid="conversation-settings"
                onClick={() => {
                  if (!conversation) return;
                  setSettingsConversation(conversation);
                  setSettingsGroup(conversationGroup);
                  setSettingsOpen(true);
                }}
              >
                <SettingsGear />
              </button>
            ) : null}
          </div>
          <div
            key={chatId ?? "closed"}
            className="message-list"
            ref={messageListRef}
            data-testid="message-list"
            data-chat-id={chatId ?? ""}
          >
            {blockers.map((blocker) => (
              <p key={blocker} className="login-error">
                {blocker}
              </p>
            ))}
            {loading ? (
              <div
                className="message-loading"
                data-testid="message-loading"
                role="status"
                aria-live="polite"
              >
                <span className="sr-only">{t("loadingMessages")}</span>
                <div className="bubble skeleton-bubble" aria-hidden="true" />
                <div className="bubble skeleton-bubble is-mine" aria-hidden="true" />
                <div className="bubble skeleton-bubble" aria-hidden="true" />
              </div>
            ) : null}
            {!loading && thread.length === 0 && blockers.length === 0 ? (
              <p className="muted">{t("noMessages")}</p>
            ) : null}
            {thread.map((message) => (
              <div
                key={message.id}
                className={`bubble ${message.mine ? "is-mine" : ""}`}
              >
                {message.mine ? (
                  <small>{message.when}</small>
                ) : (
                  <small>
                    {displayHandle(message.author)} · {message.when}
                  </small>
                )}
                <p>{message.text}</p>
                {message.mine && message.status ? (
                  <small
                    className={`send-status ${message.status === "failed" ? "is-failed" : ""}`}
                    data-testid="send-status"
                  >
                    {message.status === "sending"
                      ? t("sending")
                      : message.status === "sent"
                        ? t("sent")
                        : t("failed")}
                    {message.status === "failed" ? (
                      <button
                        type="button"
                        className="retry-send"
                        onClick={() => onRetry(message)}
                      >
                        {t("retry")}
                      </button>
                    ) : null}
                  </small>
                ) : null}
              </div>
            ))}
          </div>
          <form className="composer" onSubmit={(event) => void submit(event)}>
            <label className="sr-only" htmlFor="message-draft">
              {t("messageChat", { name: displayHandle(conversation?.name ?? t("chat")) })}
            </label>
            <textarea
              id="message-draft"
              rows={2}
              placeholder={t("messageChat", { name: displayHandle(conversation?.name ?? t("chat")) })}
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              disabled={!conversation}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit" disabled={!conversation || sending}>
              {sending ? t("sending") : t("send")}
            </button>
          </form>
        </section>
      </div>
      {createOpen ? (
        <CreateGroupModal
          kind="messenger-only"
          bootstrap={bootstrap}
          onClose={() => setCreateOpen(false)}
          onCreated={onCreated}
        />
      ) : null}
      {settingsOpen && settingsConversation ? (
        <ConversationSettingsModal
          conversation={settingsConversation}
          group={settingsGroup}
          contacts={conversations}
          viewerDid={profile.did}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsConversation(null);
            setSettingsGroup(null);
          }}
          onSaved={onConversationSaved}
          onRemovedGroup={
            settingsConversation.groupDid
              ? () => onRemovedGroup(settingsConversation.groupDid as string)
              : undefined
          }
          onLeftGroup={
            settingsConversation.groupDid
              ? () => onLeftGroup(settingsConversation.groupDid as string)
              : undefined
          }
          onRemovedContact={
            settingsConversation.kind === "contact" ? () => onRemovedContact() : undefined
          }
          onOptimisticLeave={
            settingsConversation.groupDid
              ? () => onOptimisticLeave(settingsConversation.groupDid as string)
              : undefined
          }
          onOptimisticRemoveContact={
            settingsConversation.did
              ? () => onOptimisticRemoveContact(settingsConversation.did as string)
              : undefined
          }
          onRestoreLists={onRestoreLists}
          onMembersChanged={() => {
            void onCreated();
          }}
        />
      ) : null}
    </aside>
  );
}

function PhoneTabs({
  phonePane,
  groupsCount,
  messagesCount,
  unreadLoading,
  readPending,
  onGroups,
  onMoments,
  onMessages,
}: Readonly<{
  phonePane: PhonePane;
  groupsCount: number;
  messagesCount: number;
  unreadLoading: boolean;
  readPending: string | null;
  onGroups: () => void;
  onMoments: () => void;
  onMessages: () => void;
}>) {
  const { t } = usePreferences();
  const tabs: {
    id: PhonePane;
    label: string;
    count: number;
    onClick: () => void;
  }[] = [
    { id: "groups", label: t("groups"), count: groupsCount, onClick: onGroups },
    { id: "moments", label: t("moments"), count: 0, onClick: onMoments },
    { id: "messages", label: t("messages"), count: messagesCount, onClick: onMessages },
  ];
  return (
    <nav className="phone-tabs" aria-label={t("phoneSections")}>
      {tabs.map((tab) => {
        const pending =
          (tab.id === "messages" && Boolean(readPending?.startsWith("group:") || readPending?.startsWith("contact:"))) ||
          (tab.id === "groups" &&
            (readPending === "notifications" || Boolean(readPending?.startsWith("group:"))));
        return (
          <button
            key={tab.id}
            type="button"
            className={phonePane === tab.id ? "is-selected" : ""}
            aria-current={phonePane === tab.id ? "page" : undefined}
            aria-busy={pending}
            onClick={tab.onClick}
          >
            {tab.label}
            {unreadLoading && (tab.id === "groups" || tab.id === "messages") ? (
              <span
                className="unread-count is-loading"
                data-testid={`${tab.id}-tab-count-loading`}
                aria-label={t("loadingUnread")}
              >
                …
              </span>
            ) : null}
            {!unreadLoading && tab.count > 0 ? (
              <span
                className={`unread-count ${pending ? "is-pending" : ""}`}
                data-testid={`${tab.id}-tab-count`}
              >
                {tab.count}
              </span>
            ) : null}
            {pending ? <span className="sr-only">{t("markingRead")}</span> : null}
          </button>
        );
      })}
    </nav>
  );
}

function contactRequestKey(request: ContactRequest): string {
  return request.space && request.did ? request.did : request.groupDid;
}

function AcceptInviteButton({
  groupDid,
  contactDid,
  onAcceptedInvite,
  onOptimisticAccept,
  onRestoreLists,
}: Readonly<{
  groupDid: string;
  contactDid?: string;
  onAcceptedInvite: () => Promise<void>;
  onOptimisticAccept: (groupDid: string) => void;
  onRestoreLists: () => void;
}>) {
  const { t } = usePreferences();
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function respond(kind: "accept" | "decline") {
    setPending(kind);
    setError(null);
    if (kind === "accept") onOptimisticAccept(groupDid);
    try {
      await readJson(
        await fetch(contactDid ? "/api/family/contacts" : "/api/family/invite", {
          method: contactDid ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...(contactDid ? { did: contactDid } : { group: groupDid }),
            accept: kind === "accept",
            decline: kind === "decline",
          }),
        }),
      );
      await onAcceptedInvite();
    } catch (acceptError) {
      onRestoreLists();
      setError(
        acceptError instanceof Error
          ? acceptError.message
          : kind === "accept"
            ? t("couldNotAcceptInvite")
            : t("couldNotDeclineInvite"),
      );
      setPending(null);
    }
  }

  return (
    <span className="accept-invite">
      <button type="button" disabled={Boolean(pending)} onClick={() => void respond("accept")}>
        {pending === "accept" ? t("accepting") : t("accept")}
      </button>
      <button
        type="button"
        className="decline-invite"
        disabled={Boolean(pending)}
        onClick={() => void respond("decline")}
      >
        {pending === "decline" ? t("decliningInvite") : t("declineInvite")}
      </button>
      {error ? <small className="login-error">{error}</small> : null}
    </span>
  );
}

function CenterContent({
  menuId,
  groupName,
  profile,
  notifications,
  notificationsLoading,
  invites,
  contactRequests,
  notices,
  onAcceptedInvite,
  onOptimisticAccept,
  onRestoreLists,
}: Readonly<{
  menuId: MenuId;
  groupName: string;
  profile: SignedInProfile;
  notifications: Moment[];
  notificationsLoading: boolean;
  invites: FamilyInvite[];
  contactRequests: ContactRequest[];
  notices: NoticeItem[];
  onAcceptedInvite: () => Promise<void>;
  onOptimisticAccept: (groupDid: string) => void;
  onRestoreLists: () => void;
}>) {
  const { t, language, theme, setLanguage, setTheme } = usePreferences();
  if (menuId === "profile") {
    return (
      <section className="detail-card">
        <p>{t("profileHelp")}</p>
        <dl>
          <div>
            <dt>{t("handle")}</dt>
            <dd>@{displayHandle(profile.handle)}</dd>
          </div>
          <div>
            <dt>{t("did")}</dt>
            <dd>{profile.did}</dd>
          </div>
          <div>
            <dt>{t("feedView")}</dt>
            <dd>{groupName}</dd>
          </div>
        </dl>
      </section>
    );
  }

  if (menuId === "settings") {
    return (
      <section className="detail-card">
        <p>{t("settingsHelp")}</p>
        <label className="settings-field">
          {t("language")}
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value as typeof language)}
          >
            <option value="device">{t("languageDevice")}</option>
            <option value="en">{t("languageEnglish")}</option>
            <option value="fr">{t("languageFrench")}</option>
          </select>
        </label>
        <label className="settings-field">
          {t("theme")}
          <select
            value={theme}
            onChange={(event) => setTheme(event.target.value as typeof theme)}
          >
            <option value="default">{t("themeDefault")}</option>
            <option value="ocean">{t("themeOcean")}</option>
            <option value="night">{t("themeNight")}</option>
          </select>
        </label>
        <PhoneInstallSettings />
        <PhoneNotificationSettings />
      </section>
    );
  }

  const empty =
    invites.length === 0 &&
    contactRequests.length === 0 &&
    notices.filter((item) => item.kind === "moment" || item.kind === "contact-accepted")
      .length === 0 &&
    notifications.length === 0;

  return (
    <section className="detail-card">
      {invites.length > 0 ? (
        <ul className="settings-list" data-testid="invite-notifications">
          {invites.map((invite) => (
            <li key={invite.groupDid}>
              <span>
                {t("inviteTo", { name: displayHandle(invite.name) })}
                {invite.message ? ` · ${displayHandlesInText(invite.message)}` : ""}
              </span>
              <AcceptInviteButton
                groupDid={invite.groupDid}
                onAcceptedInvite={onAcceptedInvite}
                onOptimisticAccept={onOptimisticAccept}
                onRestoreLists={onRestoreLists}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {contactRequests.length > 0 ? (
        <ul className="settings-list" data-testid="contact-request-notifications">
          {contactRequests.map((request) => (
            <li key={contactRequestKey(request)}>
              <span>{t("contactRequestFrom", { name: displayHandle(request.name) })}</span>
              <AcceptInviteButton
                groupDid={contactRequestKey(request)}
                contactDid={request.space ? request.did : undefined}
                onAcceptedInvite={onAcceptedInvite}
                onOptimisticAccept={onOptimisticAccept}
                onRestoreLists={onRestoreLists}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {notices.some((item) => item.kind === "contact-accepted") ? (
        <ul className="settings-list" data-testid="contact-accepted-notifications">
          {notices
            .filter((item) => item.kind === "contact-accepted")
            .map((item) => (
              <li key={item.id}>{t("contactAccepted", { name: displayHandle(item.title) })}</li>
            ))}
        </ul>
      ) : null}
      {notificationsLoading ? (
        <ListPlaceholder label={t("loadingNotifications")} />
      ) : empty ? (
        <p className="muted">{t("noNotifications")}</p>
      ) : (
        <ul className="settings-list">
          {(notices.filter((item) => item.kind === "moment").length > 0
            ? notices.filter((item) => item.kind === "moment")
            : notifications.map((moment) => ({
                id: moment.id,
                title: displayHandle(moment.author),
                preview: t("postedIn", {
                  author: displayHandle(moment.author),
                  group: moment.groupName,
                }),
              }))
          ).map((item) => (
            <li key={item.id}>{displayHandlesInText(item.preview)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
