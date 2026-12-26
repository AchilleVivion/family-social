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
import {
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
import { initialsFromHandle } from "@/lib/atproto/handle";
import { HOME_VIEW_ID } from "@/lib/family/lexicons";
import { appendMomentComment, applyViewerReaction } from "@/lib/family/reaction-view";
import {
  appendIncomingMessage,
  applyInboxSnapshot,
  clearUnread,
  isStaleThreadResponse,
  markMessageStatus,
  mergeServerThread,
  optimisticMessage,
  rememberThread,
  threadNeedsLoad,
  visibleThread,
  type ThreadCache,
  type UnreadCounts,
} from "@/lib/family/messenger-state";
import { initialsFromName } from "@/lib/family/time";
import type {
  ChatMessage,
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
  ThreadResponse,
} from "@/lib/family/types";

type SignedInProfile = {
  did: string;
  handle: string;
};

type PhonePane = "groups" | "moments" | "messages";

const menuItems: { id: MenuId; label: string }[] = [
  { id: "profile", label: "Profile" },
  { id: "settings", label: "Settings" },
  { id: "notifications", label: "Notifications" },
];

function initialsAvatar(initials: string, tone = "warm") {
  return (
    <span className={`avatar avatar-${tone}`} aria-hidden="true">
      {initials}
    </span>
  );
}

function conversationKindLabel(kind: Conversation["kind"]) {
  if (kind === "famileo-group") return "Famileo group chat";
  if (kind === "messenger-group") return "Messenger group";
  return "Contact";
}

function phoneHeading(
  pane: PhonePane,
  chatOpen: boolean,
  conversationName: string,
  groupName: string,
) {
  if (pane === "messages") return chatOpen ? conversationName : "Messages";
  if (pane === "groups") return "FamilySocial";
  return groupName;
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

export function AppShell() {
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
  const [toast, setToast] = useState<InboxItem | null>(null);
  const [draft, setDraft] = useState("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const chatIdRef = useRef<string | null>(null);
  const chatOpenRef = useRef(false);
  const threadRequestRef = useRef(0);
  const inboxPrimedRef = useRef(false);
  const seenRef = useRef<Record<string, string>>({});
  const unreadRef = useRef<UnreadCounts>({});
  const threadCacheRef = useRef<ThreadCache>({});
  const toastTimerRef = useRef<number | null>(null);

  const visible = visibleThread(threadCache, chatId, chatOpen);
  const thread = visible.messages;
  const threadBlockers = visible.blockers;

  const famileoGroups = useMemo(
    () => (bootstrap?.groups ?? []).filter((group) => group.kind === "famileo"),
    [bootstrap],
  );
  const selectedGroup =
    groupId === HOME_VIEW_ID
      ? null
      : famileoGroups.find((group) => group.did === groupId) ?? null;
  const groupName = selectedGroup?.name ?? "Home";
  const conversation =
    bootstrap?.conversations.find((item) => item.id === chatId) ?? null;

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
  }

  function showToast(item: InboxItem) {
    setToast(item);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }

  function applyInbox(items: InboxItem[]) {
    const result = applyInboxSnapshot({
      items,
      seen: seenRef.current,
      unread: unreadRef.current,
      primed: inboxPrimedRef.current,
      openChatId: chatIdRef.current,
      chatOpen: chatOpenRef.current,
    });
    seenRef.current = result.seen;
    unreadRef.current = result.unread;
    inboxPrimedRef.current = result.primed;
    setUnread(result.unread);
    const latest = result.incoming.at(-1);
    if (latest) showToast(latest);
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
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Could not load family data.");
          setFeedLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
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

    function startPoll() {
      if (pollTimer != null) return;
      void pollInbox();
      pollTimer = window.setInterval(() => void pollInbox(), 2500);
    }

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
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
    // applyInbox reads refs so the live subscription can stay mounted for the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStatus]);

  function selectGroup(next: string) {
    setGroupId(next);
    setMenuId("moments");
    setPhonePane("moments");
    setFeedActionError(null);
    feedRef.current?.scrollTo({ top: 0 });
    void refreshFeed(next).catch((error: unknown) => {
      setFeed([]);
      setFeedBlockers([
        error instanceof Error ? error.message : "Could not load this feed.",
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
        error instanceof Error ? error.message : "Could not save that reaction.",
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
              author: profile?.handle ?? "You",
              authorDid: profile?.did ?? "",
              text,
              when: "Just now",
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
    void refreshThread(next).catch((error: unknown) => {
      if (isStaleThreadResponse(next, chatIdRef.current, chatOpenRef.current)) return;
      writeCache(
        rememberThread(threadCacheRef.current, next, {
          messages: threadCacheRef.current[next]?.messages ?? [],
          blockers: [
            error instanceof Error ? error.message : "Could not load this chat.",
          ],
        }),
      );
      setThreadLoadingChatId(null);
    });
  }

  function closeChat() {
    chatOpenRef.current = false;
    setChatOpen(false);
    setThreadLoadingChatId(null);
  }

  function openMenu(next: MenuId) {
    setMenuId(next);
    if (next === "moments") {
      setPhonePane("moments");
    } else {
      setPhonePane("groups");
      leftScrollRef.current?.scrollTo({ top: 0 });
    }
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
        <p className="muted">Checking sign-in…</p>
      </main>
    );
  }

  if (sessionStatus === "out" || !profile) {
    return (
      <Suspense fallback={<main className="login-screen">Loading sign-in…</main>}>
        <LoginScreen />
      </Suspense>
    );
  }

  return (
    <div className="app-shell">
      <header className="phone-topbar">
        <p className="brand-kicker">FamilySocial</p>
        <h1 className="phone-title">
          {phoneHeading(
            phonePane,
            chatOpen,
            conversation?.name ?? "Messages",
            groupName,
          )}
        </h1>
      </header>

      {toast ? (
        <div className="message-toast" role="status" data-testid="message-toast">
          <strong>{toast.conversationName}</strong>
          <p>
            {toast.author}: {toast.preview}
          </p>
        </div>
      ) : null}

      <div className="app-panes">
        <LeftPane
          phonePane={phonePane}
          menuId={menuId}
          groupId={groupId}
          groupName={groupName}
          profile={profile}
          groups={famileoGroups}
          bootstrap={bootstrap}
          loadError={loadError}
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
          memberCount={selectedGroup?.memberCount ?? famileoGroups.reduce((sum, group) => sum + group.memberCount, 0)}
          feed={feed}
          feedLoading={feedLoading}
          feedActionError={feedActionError}
          blockers={[loadError, ...(bootstrap?.blockers ?? []), ...feedBlockers].filter(
            (item): item is string => Boolean(item),
          )}
          feedRef={feedRef}
          profile={profile}
          contacts={bootstrap?.conversations ?? []}
          invites={bootstrap?.invites ?? []}
          notifications={feed.slice(0, 8)}
          onRefreshFeed={() => refreshFeed(groupId)}
          onReact={reactToMoment}
          onComment={commentOnOpenMoment}
          onAcceptedInvite={async () => {
            await refreshBootstrap();
            await refreshFeed(groupId);
          }}
          onMembersChanged={() => {
            void refreshBootstrap();
          }}
        />
        <MessengerPane
          phonePane={phonePane}
          chatOpen={chatOpen}
          chatId={chatId}
          conversation={conversation}
          conversations={bootstrap?.conversations ?? []}
          thread={thread}
          blockers={threadBlockers}
          loading={threadNeedsLoad(
            threadCache,
            chatId,
            chatOpen,
            threadLoadingChatId,
          )}
          unread={unread}
          draft={draft}
          messageListRef={messageListRef}
          bootstrap={bootstrap}
          onSelectChat={selectChat}
          onCloseChat={closeChat}
          onDraftChange={setDraft}
          onSend={sendMessage}
          onRetry={retryMessage}
          onCreated={async () => {
            await refreshBootstrap();
          }}
        />
      </div>

      <PhoneTabs
        phonePane={phonePane}
        onGroups={() => setPhonePane("groups")}
        onMoments={() => {
          setPhonePane("moments");
          setMenuId("moments");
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
  groupName,
  profile,
  groups,
  bootstrap,
  loadError,
  leftScrollRef,
  onOpenMenu,
  onSelectGroup,
  onCreated,
  onSignedOut,
}: Readonly<{
  phonePane: PhonePane;
  menuId: MenuId;
  groupId: string;
  groupName: string;
  profile: SignedInProfile;
  groups: FamilyGroup[];
  bootstrap: FamilyBootstrap | null;
  loadError: string | null;
  leftScrollRef: RefObject<HTMLDivElement | null>;
  onOpenMenu: (next: MenuId) => void;
  onSelectGroup: (next: string) => void;
  onCreated: () => Promise<void>;
  onSignedOut: () => void;
}>) {
  const [createOpen, setCreateOpen] = useState(false);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    onSignedOut();
  }

  return (
    <aside
      className={paneClass("pane pane-left", phonePane === "groups")}
      aria-label="Menu and groups"
    >
      <div className="pane-scroll" ref={leftScrollRef}>
        <div className="brand-block">
          <p className="brand-kicker">Private family circle</p>
          <h1>FamilySocial</h1>
          <p className="signed-in">
            {initialsAvatar(initialsFromHandle(profile.handle))}
            <span>
              <strong>@{profile.handle}</strong>
              <small>Signed in with Atmosphere</small>
            </span>
          </p>
          <button type="button" className="sign-out" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>

        <nav className="menu-nav" aria-label="App menu">
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`menu-item ${menuId === item.id ? "is-selected" : ""}`}
              aria-current={menuId === item.id ? "page" : undefined}
              onClick={() => onOpenMenu(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {menuId !== "moments" ? (
          <section className="phone-menu-detail" aria-live="polite">
            <CenterContent
              menuId={menuId}
              groupName={groupName}
              profile={profile}
              notifications={[]}
              notificationsLoading={!bootstrap && !loadError}
              invites={bootstrap?.invites ?? []}
              onAcceptedInvite={onCreated}
            />
          </section>
        ) : null}

        <section className="group-list" aria-labelledby="groups-heading">
          <div className="list-heading">
            <h2 id="groups-heading">Your groups</h2>
            <button
              type="button"
              className="create-plus"
              aria-label="Create a moments group"
              data-testid="create-moments-group"
              onClick={() => setCreateOpen(true)}
            >
              +
            </button>
          </div>
          <p className="muted">
            Home shows every Famileo group you belong to. Groups come from the
            group host.
          </p>
          {loadError ? <p className="login-error">{loadError}</p> : null}
          {!bootstrap && !loadError ? <ListPlaceholder label="Loading groups…" /> : null}
          <button
            type="button"
            className={`group-item ${groupId === HOME_VIEW_ID ? "is-selected" : ""}`}
            aria-pressed={groupId === HOME_VIEW_ID}
            onClick={() => onSelectGroup(HOME_VIEW_ID)}
          >
            <span className="group-name">Home</span>
            <span className="muted">Moments from every Famileo group</span>
          </button>
          {groups.map((item) => (
            <button
              key={item.did}
              type="button"
              className={`group-item ${groupId === item.did ? "is-selected" : ""}`}
              aria-pressed={groupId === item.did}
              onClick={() => onSelectGroup(item.did)}
            >
              <span className="group-name">{item.name}</span>
              <span className="muted">
                {item.memberCount} members · {item.handle}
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
  const [displayName, setDisplayName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const moments = kind === "famileo";
  const headingId = moments ? "create-moments-heading" : "create-messenger-heading";
  const title = moments ? "Create a moments group" : "Create a messenger group";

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
          : "Could not create the group.",
      );
    } finally {
      setPending(false);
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
            Close
          </button>
        </header>
        <p className="muted">
          {moments
            ? "This group gets a moments feed and a matching messenger chat."
            : "This group stays in the chat list."}
        </p>
        {bootstrap && !bootstrap.canCreateGroup ? (
          <p className="muted">
            This host starts groups for founders. Redeem an invite code if you have
            one.
          </p>
        ) : null}
        {error ? (
          <p className="login-error" data-testid="create-group-error">
            {error}
          </p>
        ) : null}
        <label>
          Name
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
        </label>
        {bootstrap?.inviteCodeRequired ? (
          <label>
            Invite code
            <input
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value)}
              placeholder="optional if you are already a founder"
            />
          </label>
        ) : null}
        <button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create group"}
        </button>
      </form>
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
  notifications,
  onRefreshFeed,
  onReact,
  onComment,
  onAcceptedInvite,
  onMembersChanged,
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
  notifications: Moment[];
  onRefreshFeed: () => Promise<void>;
  onReact: (moment: Moment, emoji: string | null) => Promise<void>;
  onComment: (moment: Moment, text: string) => Promise<void>;
  onAcceptedInvite: () => Promise<void>;
  onMembersChanged: () => void;
}>) {
  const [membersOpen, setMembersOpen] = useState(false);
  const [memberCountByGroup, setMemberCountByGroup] = useState<Record<string, number>>({});
  const shownMemberCount = selectedGroup
    ? (memberCountByGroup[selectedGroup.did] ?? memberCount)
    : memberCount;
  const [shareOpen, setShareOpen] = useState(false);
  const [openMoment, setOpenMoment] = useState<OpenMoment | null>(null);
  const [photo, setPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const liveItem = openMoment
    ? feed.find((item) => item.id === openMoment.moment.id)
    : undefined;
  const liveMoment = openMoment
    ? { ...openMoment, moment: liveItem ?? openMoment.moment }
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
            aria-label="Refresh feed"
            aria-busy={refreshing}
            onClick={() => void refreshNow()}
            disabled={refreshing}
          >
            {refreshing ? "…" : "↻"}
          </button>
          <div>
            <p className="brand-kicker">Moments</p>
            <h2>{groupName}</h2>
          </div>
        </div>
        {selectedGroup ? (
          <button
            type="button"
            className="member-count"
            onClick={() => setMembersOpen(true)}
          >
            {shownMemberCount} members
          </button>
        ) : (
          <p className="muted">All Famileo groups</p>
        )}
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
                Share a moment
              </button>
            ) : (
              <p className="muted">
                Home is a combined view, not a group. Choose a Famileo group to
                share a moment.
              </p>
            )}
            {feedLoading ? <FeedPlaceholder /> : null}
            {!feedLoading && feed.length === 0 ? (
              <p className="muted">No moments yet in this view.</p>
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
              notificationsLoading={feedLoading}
              invites={invites}
              onAcceptedInvite={onAcceptedInvite}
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

function MessengerPane({
  phonePane,
  chatOpen,
  chatId,
  conversation,
  conversations,
  thread,
  blockers,
  loading,
  unread,
  draft,
  messageListRef,
  bootstrap,
  onSelectChat,
  onCloseChat,
  onDraftChange,
  onSend,
  onRetry,
  onCreated,
}: Readonly<{
  phonePane: PhonePane;
  chatOpen: boolean;
  chatId: string | null;
  conversation: Conversation | null;
  conversations: Conversation[];
  thread: ChatMessage[];
  blockers: string[];
  loading: boolean;
  unread: UnreadCounts;
  draft: string;
  messageListRef: RefObject<HTMLDivElement | null>;
  bootstrap: FamilyBootstrap | null;
  onSelectChat: (next: string) => void;
  onCloseChat: () => void;
  onDraftChange: (value: string) => void;
  onSend: (event: SubmitEvent<HTMLFormElement>) => void;
  onRetry: (message: ChatMessage) => void;
  onCreated: () => Promise<void>;
}>) {
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <aside
      className={paneClass(
        "pane pane-right",
        phonePane === "messages",
        chatOpen ? "is-chat-open" : "",
      )}
      aria-label="Messenger"
    >
      <div className="messenger-shell">
        <section className="chat-directory" aria-labelledby="chats-heading">
          <div className="center-head">
            <div>
              <p className="brand-kicker">Messenger</p>
              <h2 id="chats-heading">Chats</h2>
            </div>
            <button
              type="button"
              className="create-plus"
              aria-label="Create a messenger group"
              data-testid="create-messenger-group"
              onClick={() => setCreateOpen(true)}
            >
              +
            </button>
          </div>
          <div className="chat-list" data-testid="chat-list">
            {conversations.length === 0 ? (
              <p className="muted">No chats yet.</p>
            ) : null}
            {conversations.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chat-item ${chatId === item.id ? "is-selected" : ""}`}
                aria-pressed={chatId === item.id}
                onClick={() => onSelectChat(item.id)}
              >
                {initialsAvatar(initialsFromName(item.name), "purple")}
                <span className="chat-item-copy">
                  <span className="group-name">{item.name}</span>
                  <span className="muted">{conversationKindLabel(item.kind)}</span>
                </span>
                {unread[item.id] ? (
                  <span className="unread-count" data-testid={`unread-${item.id}`}>
                    {unread[item.id]}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </section>

        <section
          className="chat-thread"
          aria-label={`${conversation?.name ?? "Chat"} thread`}
        >
          <div className="center-head chat-thread-head">
            <button
              type="button"
              className="chat-back"
              onClick={onCloseChat}
              aria-label="Back to chats"
            >
              <span aria-hidden="true">←</span>
            </button>
            <div>
              <p className="brand-kicker">
                {conversation ? conversationKindLabel(conversation.kind) : "Chat"}
              </p>
              <h2>{conversation?.name ?? "Messages"}</h2>
            </div>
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
                <span className="sr-only">Loading messages</span>
                <div className="bubble skeleton-bubble" aria-hidden="true" />
                <div className="bubble skeleton-bubble is-mine" aria-hidden="true" />
                <div className="bubble skeleton-bubble" aria-hidden="true" />
              </div>
            ) : null}
            {!loading && thread.length === 0 && blockers.length === 0 ? (
              <p className="muted">No messages yet in this chat.</p>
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
                    {message.author} · {message.when}
                  </small>
                )}
                <p>{message.text}</p>
                {message.mine && message.status ? (
                  <small
                    className={`send-status ${message.status === "failed" ? "is-failed" : ""}`}
                    data-testid="send-status"
                  >
                    {message.status === "sending"
                      ? "Sending"
                      : message.status === "sent"
                        ? "Sent"
                        : "Failed"}
                    {message.status === "failed" ? (
                      <button
                        type="button"
                        className="retry-send"
                        onClick={() => onRetry(message)}
                      >
                        Retry
                      </button>
                    ) : null}
                  </small>
                ) : null}
              </div>
            ))}
          </div>
          <form className="composer" onSubmit={onSend}>
            <label className="sr-only" htmlFor="message-draft">
              Message {conversation?.name ?? "chat"}
            </label>
            <textarea
              id="message-draft"
              rows={2}
              placeholder={`Message ${conversation?.name ?? "chat"}`}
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
            <button type="submit" disabled={!conversation}>
              Send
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
    </aside>
  );
}

function PhoneTabs({
  phonePane,
  onGroups,
  onMoments,
  onMessages,
}: Readonly<{
  phonePane: PhonePane;
  onGroups: () => void;
  onMoments: () => void;
  onMessages: () => void;
}>) {
  const tabs: { id: PhonePane; label: string; onClick: () => void }[] = [
    { id: "groups", label: "Groups", onClick: onGroups },
    { id: "moments", label: "Moments", onClick: onMoments },
    { id: "messages", label: "Messages", onClick: onMessages },
  ];
  return (
    <nav className="phone-tabs" aria-label="Phone sections">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className={phonePane === tab.id ? "is-selected" : ""}
          aria-current={phonePane === tab.id ? "page" : undefined}
          onClick={tab.onClick}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

function AcceptInviteButton({
  groupDid,
  onAcceptedInvite,
}: Readonly<{
  groupDid: string;
  onAcceptedInvite: () => Promise<void>;
}>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setPending(true);
    setError(null);
    try {
      await readJson(
        await fetch("/api/family/invite", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ group: groupDid, accept: true }),
        }),
      );
      await onAcceptedInvite();
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : "Could not accept that invite.");
      setPending(false);
    }
  }

  return (
    <span className="accept-invite">
      <button type="button" disabled={pending} onClick={() => void accept()}>
        {pending ? "Accepting…" : "Accept"}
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
  onAcceptedInvite,
}: Readonly<{
  menuId: MenuId;
  groupName: string;
  profile: SignedInProfile;
  notifications: Moment[];
  notificationsLoading: boolean;
  invites: FamilyInvite[];
  onAcceptedInvite: () => Promise<void>;
}>) {
  if (menuId === "profile") {
    return (
      <section className="detail-card">
        <h2>Profile</h2>
        <p>Signed in with your Atmosphere account. Posts stay on member PDSes.</p>
        <dl>
          <div>
            <dt>Handle</dt>
            <dd>@{profile.handle}</dd>
          </div>
          <div>
            <dt>DID</dt>
            <dd>{profile.did}</dd>
          </div>
          <div>
            <dt>Feed view</dt>
            <dd>{groupName}</dd>
          </div>
        </dl>
      </section>
    );
  }

  if (menuId === "settings") {
    return (
      <section className="detail-card">
        <h2>Settings</h2>
        <p>
          FamilySocial does not store family posts or messages on this server.
          Records stay on each member&apos;s PDS, gated by the group host.
        </p>
      </section>
    );
  }

  return (
    <section className="detail-card">
      <h2>Notifications</h2>
      {invites.length > 0 ? (
        <ul className="settings-list" data-testid="invite-notifications">
          {invites.map((invite) => (
            <li key={invite.groupDid}>
              <span>
                Invite to {invite.name}
                {invite.message ? ` · ${invite.message}` : ""}
              </span>
              <AcceptInviteButton
                groupDid={invite.groupDid}
                onAcceptedInvite={onAcceptedInvite}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {notificationsLoading ? (
        <ListPlaceholder label="Loading notifications…" />
      ) : notifications.length === 0 && invites.length === 0 ? (
        <p className="muted">No recent moments.</p>
      ) : (
        <ul className="settings-list">
          {notifications.map((moment) => (
            <li key={moment.id}>
              {moment.author} posted in {moment.groupName}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
