"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type SubmitEvent,
} from "react";
import { LoginScreen } from "@/components/login-screen";
import { initialsFromHandle } from "@/lib/atproto/handle";
import {
  conversationById,
  conversations,
  emptyDrafts,
  groupById,
  groups,
  momentsForGroup,
  seededThreads,
  type ChatId,
  type ChatMessage,
  type Conversation,
  type GroupId,
  type MenuId,
} from "@/lib/placeholder/family";

type SignedInProfile = {
  did: string;
  handle: string;
};

type PhonePane = "groups" | "moments" | "messages";

const menuItems: { id: MenuId; label: string }[] = [
  { id: "moments", label: "Moments" },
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

export function AppShell() {
  const [sessionStatus, setSessionStatus] = useState<"loading" | "in" | "out">(
    "loading",
  );
  const [profile, setProfile] = useState<SignedInProfile | null>(null);
  const [groupId, setGroupId] = useState<GroupId>("family");
  const [chatId, setChatId] = useState<ChatId>("chat-family");
  const [chatOpen, setChatOpen] = useState(false);
  const [menuId, setMenuId] = useState<MenuId>("moments");
  const [phonePane, setPhonePane] = useState<PhonePane>("moments");
  const [drafts, setDrafts] = useState(emptyDrafts);
  const [threads, setThreads] = useState(seededThreads);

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

  const group = groupById(groupId);
  const conversation = conversationById(chatId);
  const feed = useMemo(() => momentsForGroup(groupId), [groupId]);
  const thread = threads[chatId];
  const messageListRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const leftScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = messageListRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [chatId, thread.length, phonePane, chatOpen]);

  function selectGroup(next: GroupId) {
    setGroupId(next);
    setMenuId("moments");
    setPhonePane("moments");
    feedRef.current?.scrollTo({ top: 0 });
  }

  function selectChat(next: ChatId) {
    setChatId(next);
    setChatOpen(true);
    setPhonePane("messages");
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

  function sendMessage(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = drafts[chatId].trim();
    if (!text) return;
    const next: ChatMessage = {
      id: `local-${chatId}-${thread.length + 1}`,
      chatId,
      author: profile?.handle ?? "You",
      initials: initialsFromHandle(profile?.handle ?? "you"),
      text,
      when: "Now",
      mine: true,
    };
    setThreads((current) => ({
      ...current,
      [chatId]: [...current[chatId], next],
    }));
    setDrafts((current) => ({ ...current, [chatId]: "" }));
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
          {phoneHeading(phonePane, chatOpen, conversation.name, group.name)}
        </h1>
      </header>

      <div className="app-panes">
        <LeftPane
          phonePane={phonePane}
          menuId={menuId}
          groupId={groupId}
          groupName={group.name}
          profile={profile}
          leftScrollRef={leftScrollRef}
          onOpenMenu={openMenu}
          onSelectGroup={selectGroup}
          onSignedOut={() => {
            setProfile(null);
            setSessionStatus("out");
          }}
        />
        <CenterPane
          phonePane={phonePane}
          menuId={menuId}
          group={group}
          feed={feed}
          feedRef={feedRef}
          profile={profile}
        />
        <MessengerPane
          phonePane={phonePane}
          chatOpen={chatOpen}
          chatId={chatId}
          conversation={conversation}
          thread={thread}
          draft={drafts[chatId]}
          messageListRef={messageListRef}
          onSelectChat={selectChat}
          onCloseChat={() => setChatOpen(false)}
          onDraftChange={(value) =>
            setDrafts((current) => ({ ...current, [chatId]: value }))
          }
          onSend={sendMessage}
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
          setChatOpen(false);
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
  leftScrollRef,
  onOpenMenu,
  onSelectGroup,
  onSignedOut,
}: Readonly<{
  phonePane: PhonePane;
  menuId: MenuId;
  groupId: GroupId;
  groupName: string;
  profile: SignedInProfile;
  leftScrollRef: RefObject<HTMLDivElement | null>;
  onOpenMenu: (next: MenuId) => void;
  onSelectGroup: (next: GroupId) => void;
  onSignedOut: () => void;
}>) {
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
            />
          </section>
        ) : null}

        <section className="group-list" aria-labelledby="groups-heading">
          <h2 id="groups-heading">Your groups</h2>
          <p className="muted">
            Famileo groups for the moments feed. These are placeholders.
          </p>
          {groups.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`group-item ${groupId === item.id ? "is-selected" : ""}`}
              aria-pressed={groupId === item.id}
              onClick={() => onSelectGroup(item.id)}
            >
              <span className="group-name">{item.name}</span>
              <span className="muted">
                {item.memberCount} members · {item.blurb}
              </span>
            </button>
          ))}
        </section>
      </div>
    </aside>
  );
}

function CenterPane({
  phonePane,
  menuId,
  group,
  feed,
  feedRef,
  profile,
}: Readonly<{
  phonePane: PhonePane;
  menuId: MenuId;
  group: ReturnType<typeof groupById>;
  feed: ReturnType<typeof momentsForGroup>;
  feedRef: RefObject<HTMLDivElement | null>;
  profile: SignedInProfile;
}>) {
  return (
    <main className={paneClass("pane pane-center", phonePane === "moments")}>
      <div className="center-head">
        <div>
          <p className="brand-kicker">Moments</p>
          <h2>{group.name}</h2>
        </div>
        <p className="muted">{group.memberCount} members</p>
      </div>

      <div className="pane-scroll" ref={feedRef} data-testid="moments-feed">
        {menuId === "moments" ? (
          <>
            <button type="button" className="share-stub">
              Share a moment{" "}
              <span>Placeholder — uploads will use the moments Space later.</span>
            </button>
            {feed.map((moment) => (
              <article key={moment.id} className="moment-card">
                <header>
                  {initialsAvatar(moment.initials, "ink")}
                  <div>
                    <strong>{moment.author}</strong>
                    <small>{moment.when}</small>
                  </div>
                </header>
                <div
                  className="moment-photo"
                  style={{
                    background: `linear-gradient(145deg, ${moment.photoFrom}, ${moment.photoTo})`,
                  }}
                  role="img"
                  aria-label={moment.photoLabel}
                >
                  <span>{moment.photoLabel}</span>
                </div>
                <p>{moment.caption}</p>
              </article>
            ))}
          </>
        ) : (
          <div className="desktop-menu-detail">
            <CenterContent
              menuId={menuId}
              groupName={group.name}
              profile={profile}
            />
          </div>
        )}
      </div>
    </main>
  );
}

function MessengerPane({
  phonePane,
  chatOpen,
  chatId,
  conversation,
  thread,
  draft,
  messageListRef,
  onSelectChat,
  onCloseChat,
  onDraftChange,
  onSend,
}: Readonly<{
  phonePane: PhonePane;
  chatOpen: boolean;
  chatId: ChatId;
  conversation: Conversation;
  thread: ChatMessage[];
  draft: string;
  messageListRef: RefObject<HTMLDivElement | null>;
  onSelectChat: (next: ChatId) => void;
  onCloseChat: () => void;
  onDraftChange: (value: string) => void;
  onSend: (event: SubmitEvent<HTMLFormElement>) => void;
}>) {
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
          </div>
          <div className="chat-list" data-testid="chat-list">
            {conversations.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chat-item ${chatId === item.id ? "is-selected" : ""}`}
                aria-pressed={chatId === item.id}
                onClick={() => onSelectChat(item.id)}
              >
                {initialsAvatar(item.initials, "purple")}
                <span>
                  <span className="group-name">{item.name}</span>
                  <span className="muted">{conversationKindLabel(item.kind)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="chat-thread" aria-label={`${conversation.name} thread`}>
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
              <p className="brand-kicker">{conversationKindLabel(conversation.kind)}</p>
              <h2>{conversation.name}</h2>
            </div>
          </div>
          <div
            className="message-list"
            ref={messageListRef}
            data-testid="message-list"
          >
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
              </div>
            ))}
          </div>
          <form className="composer" onSubmit={onSend}>
            <label className="sr-only" htmlFor="message-draft">
              Message {conversation.name}
            </label>
            <textarea
              id="message-draft"
              rows={2}
              placeholder={`Message ${conversation.name}`}
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit">Send</button>
          </form>
        </section>
      </div>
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

function CenterContent({
  menuId,
  groupName,
  profile,
}: Readonly<{
  menuId: MenuId;
  groupName: string;
  profile: SignedInProfile;
}>) {
  if (menuId === "profile") {
    return (
      <section className="detail-card">
        <h2>Profile</h2>
        <p>Signed in with your Atmosphere account. Groups and posts stay placeholders for now.</p>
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
            <dt>Feed group</dt>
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
        <p>Placeholder controls for the family app. Nothing is saved yet.</p>
        <ul className="settings-list">
          <li>
            <label>
              <input type="checkbox" defaultChecked /> Notify me about new moments
            </label>
          </li>
          <li>
            <label>
              <input type="checkbox" defaultChecked /> Notify me about new messages
            </label>
          </li>
          <li>
            <label>
              <input type="checkbox" defaultChecked /> Show captions under photos
            </label>
          </li>
        </ul>
      </section>
    );
  }

  return (
    <section className="detail-card">
      <h2>Notifications</h2>
      <ul className="settings-list">
        <li>Grandma June posted in The Family</li>
        <li>Aunt Lila posted in Mom&apos;s side</li>
        <li>Grandpa Ed posted in Dad&apos;s side</li>
      </ul>
    </section>
  );
}
