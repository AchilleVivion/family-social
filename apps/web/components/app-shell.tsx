"use client";

import { useEffect, useMemo, useRef, useState, type SubmitEvent } from "react";
import {
  conversationById,
  conversations,
  emptyDrafts,
  groupById,
  groups,
  momentsForGroup,
  seededThreads,
  signedInUser,
  type ChatId,
  type ChatMessage,
  type Conversation,
  type GroupId,
  type MenuId,
} from "@/lib/placeholder/family";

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

export function AppShell() {
  const [groupId, setGroupId] = useState<GroupId>("family");
  const [chatId, setChatId] = useState<ChatId>("chat-family");
  const [phoneChatOpen, setPhoneChatOpen] = useState(false);
  const [menuId, setMenuId] = useState<MenuId>("moments");
  const [phonePane, setPhonePane] = useState<PhonePane>("moments");
  const [drafts, setDrafts] = useState(emptyDrafts);
  const [threads, setThreads] = useState(seededThreads);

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
  }, [chatId, thread.length, phonePane, phoneChatOpen]);

  function selectGroup(next: GroupId) {
    setGroupId(next);
    setMenuId("moments");
    setPhonePane("moments");
    feedRef.current?.scrollTo({ top: 0 });
  }

  function selectChat(next: ChatId) {
    setChatId(next);
    setPhoneChatOpen(true);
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
      author: signedInUser.displayName,
      initials: signedInUser.initials,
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

  const phoneTitle =
    phonePane === "messages"
      ? phoneChatOpen
        ? conversation.name
        : "Messages"
      : phonePane === "groups"
        ? "FamilySocial"
        : group.name;

  return (
    <div className="app-shell">
      <header className="phone-topbar">
        <p className="brand-kicker">FamilySocial</p>
        <h1 className="phone-title">{phoneTitle}</h1>
      </header>

      <div className="app-panes">
        <aside
          className={`pane pane-left ${phonePane === "groups" ? "is-phone-active" : ""}`}
          aria-label="Menu and groups"
        >
          <div className="pane-scroll" ref={leftScrollRef}>
            <div className="brand-block">
              <p className="brand-kicker">Private family circle</p>
              <h1>FamilySocial</h1>
              <p className="signed-in">
                {initialsAvatar(signedInUser.initials)}
                <span>
                  <strong>{signedInUser.displayName}</strong>
                  <small>@{signedInUser.handle}</small>
                </span>
              </p>
            </div>

            <nav className="menu-nav" aria-label="App menu">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`menu-item ${menuId === item.id ? "is-selected" : ""}`}
                  aria-current={menuId === item.id ? "page" : undefined}
                  onClick={() => openMenu(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {menuId !== "moments" ? (
              <section className="phone-menu-detail" aria-live="polite">
                <CenterContent menuId={menuId} groupName={group.name} />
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
                  onClick={() => selectGroup(item.id)}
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

        <main
          className={`pane pane-center ${phonePane === "moments" ? "is-phone-active" : ""}`}
        >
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
                  Share a moment
                  <span> Placeholder — uploads will use the moments Space later.</span>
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
                <CenterContent menuId={menuId} groupName={group.name} />
              </div>
            )}
          </div>
        </main>

        <aside
          className={`pane pane-right ${phonePane === "messages" ? "is-phone-active" : ""} ${phoneChatOpen ? "is-chat-open" : ""}`}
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
                    onClick={() => selectChat(item.id)}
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
              <div className="center-head">
                <div>
                  <p className="brand-kicker">{conversationKindLabel(conversation.kind)}</p>
                  <h2>{conversation.name}</h2>
                </div>
                <button
                  type="button"
                  className="chat-back"
                  onClick={() => setPhoneChatOpen(false)}
                >
                  Chats
                </button>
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
                    {!message.mine ? (
                      <small>
                        {message.author} · {message.when}
                      </small>
                    ) : (
                      <small>{message.when}</small>
                    )}
                    <p>{message.text}</p>
                  </div>
                ))}
              </div>
              <form className="composer" onSubmit={sendMessage}>
                <label className="sr-only" htmlFor="message-draft">
                  Message {conversation.name}
                </label>
                <textarea
                  id="message-draft"
                  rows={2}
                  placeholder={`Message ${conversation.name}`}
                  value={drafts[chatId]}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [chatId]: event.target.value,
                    }))
                  }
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
      </div>

      <nav className="phone-tabs" aria-label="Phone sections">
        <button
          type="button"
          className={phonePane === "groups" ? "is-selected" : ""}
          aria-current={phonePane === "groups" ? "page" : undefined}
          onClick={() => setPhonePane("groups")}
        >
          Groups
        </button>
        <button
          type="button"
          className={phonePane === "moments" ? "is-selected" : ""}
          aria-current={phonePane === "moments" ? "page" : undefined}
          onClick={() => {
            setPhonePane("moments");
            setMenuId("moments");
          }}
        >
          Moments
        </button>
        <button
          type="button"
          className={phonePane === "messages" ? "is-selected" : ""}
          aria-current={phonePane === "messages" ? "page" : undefined}
          onClick={() => {
            setPhonePane("messages");
            setPhoneChatOpen(false);
          }}
        >
          Messages
        </button>
      </nav>
    </div>
  );
}

function CenterContent({
  menuId,
  groupName,
}: Readonly<{
  menuId: MenuId;
  groupName: string;
}>) {
  if (menuId === "profile") {
    return (
      <section className="detail-card">
        <h2>Profile</h2>
        <p>
          {signedInUser.displayName} is signed in as a placeholder. ATProto
          OAuth will replace this later.
        </p>
        <dl>
          <div>
            <dt>Handle</dt>
            <dd>@{signedInUser.handle}</dd>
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
