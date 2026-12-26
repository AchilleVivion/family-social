"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SubmitEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { initialsFromName } from "@/lib/family/time";
import type {
  Conversation,
  FamilyGroup,
  GroupMember,
  Moment,
} from "@/lib/family/types";

const REACTION_CHOICES = ["❤️", "😂", "😮", "😢", "👍", "🎉", "😍", "🙏"];

function AddReactionIcon() {
  return (
    <svg className="reaction-add-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="8.4" cy="9.6" r="0.9" fill="currentColor" />
      <circle cx="13.6" cy="9.6" r="0.9" fill="currentColor" />
      <path
        d="M8.1 13.3c.8 1.2 2 1.8 2.9 1.8s2.1-.6 2.9-1.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="18.2" cy="18.2" r="3.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M18.2 16.4v3.6M16.4 18.2h3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

type OpenMoment = {
  moment: Moment;
  focusComment: boolean;
};

function initialsAvatar(initials: string, tone = "warm") {
  return (
    <span className={`avatar avatar-${tone}`} aria-hidden="true">
      {initials}
    </span>
  );
}

export function LoadingPhoto({
  src,
  alt,
  className,
}: Readonly<{
  src: string;
  alt: string;
  className: string;
}>) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const loaded = loadedSrc === src;
  const failed = failedSrc === src;

  return (
    <span className={`photo-frame ${loaded ? "is-loaded" : ""}`}>
      {!loaded && !failed ? (
        <span className="photo-placeholder" data-testid="photo-loading" aria-hidden="true" />
      ) : null}
      {failed ? <span className="photo-placeholder is-failed">Photo unavailable</span> : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={className}
        src={src}
        alt={alt}
        draggable={false}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
      />
    </span>
  );
}

export function FeedPlaceholder() {
  return (
    <div className="feed-placeholder" data-testid="feed-loading" aria-busy="true" aria-live="polite">
      <p className="muted">Loading moments…</p>
      <div className="moment-skeleton" />
      <div className="moment-skeleton" />
    </div>
  );
}

export function ListPlaceholder({ label }: Readonly<{ label: string }>) {
  return (
    <div className="list-placeholder" data-testid="list-loading" aria-busy="true" aria-live="polite">
      <p className="muted">{label}</p>
      <div className="moment-skeleton compact" />
      <div className="moment-skeleton compact" />
    </div>
  );
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

export function ModalDialog({
  labelledBy,
  label,
  className,
  testId,
  onClose,
  children,
}: Readonly<{
  labelledBy?: string;
  label?: string;
  className: string;
  testId?: string;
  onClose: () => void;
  children: ReactNode;
}>) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.setAttribute("closedby", "any");
    if (!node.open) node.showModal();
    const onDialogClose = () => onClose();
    node.addEventListener("close", onDialogClose);
    return () => node.removeEventListener("close", onDialogClose);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      aria-label={label}
      data-testid={testId}
    >
      {children}
    </dialog>
  );
}

export function MembersModal({
  group,
  contacts,
  viewerDid,
  onClose,
  onRemoved,
  onMemberCount,
}: Readonly<{
  group: FamilyGroup;
  contacts: Conversation[];
  viewerDid: string;
  onClose: () => void;
  onRemoved?: () => void;
  onMemberCount?: (count: number) => void;
}>) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [canInvite, setCanInvite] = useState(Boolean(group.viewerCanInvite || group.viewerIsAdmin));
  const [canRemove, setCanRemove] = useState(Boolean(group.viewerIsAdmin));
  const [handle, setHandle] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/family/members?group=${encodeURIComponent(group.did)}`)
      .then((response) =>
        readJson<{
          members: GroupMember[];
          viewerCanInvite: boolean;
          viewerIsAdmin: boolean;
          viewerDid: string;
        }>(response),
      )
      .then((data) => {
        if (cancelled) return;
        setMembers(data.members);
        setCanInvite(data.viewerCanInvite);
        setCanRemove(data.viewerIsAdmin);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Could not load members.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [group.did]);

  async function invite(target: string, key: string) {
    setPendingKey(key);
    setError(null);
    setStatus(null);
    try {
      await readJson(
        await fetch("/api/family/invite", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ group: group.did, handle: target }),
        }),
      );
      setHandle("");
      setStatus(`Invite sent to ${target}.`);
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Could not send that invite.");
    } finally {
      setPendingKey(null);
    }
  }

  async function removeMember(member: GroupMember) {
    const previous = members;
    setPendingKey(member.did);
    setError(null);
    setStatus(null);
    setMembers((current) => current.filter((item) => item.did !== member.did));
    onMemberCount?.(previous.length - 1);
    try {
      await readJson(
        await fetch("/api/family/members", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ group: group.did, member: member.did }),
        }),
      );
      onRemoved?.();
    } catch (removeError) {
      setMembers(previous);
      onMemberCount?.(previous.length);
      setError(
        removeError instanceof Error ? removeError.message : "Could not remove that member.",
      );
    } finally {
      setPendingKey(null);
    }
  }

  const memberDids = new Set(members.map((member) => member.did));
  const inviteContacts = contacts.filter(
    (contact) => contact.kind === "contact" && contact.did && !memberDids.has(contact.did),
  );

  return (
    <ModalDialog className="modal-card" labelledBy="members-heading" onClose={onClose}>
      <header className="modal-head">
        <h2 id="members-heading">{group.name} members</h2>
        <button type="button" className="modal-close" onClick={onClose}>
          Close
        </button>
      </header>
      {error ? <p className="login-error">{error}</p> : null}
      {pendingKey && members.every((member) => member.did !== pendingKey) ? (
        <p className="muted" data-testid="member-removing">
          Removing…
        </p>
      ) : null}
      {loading ? (
        <ListPlaceholder label="Loading members…" />
      ) : (
        <ul className="member-list" data-testid="member-list">
          {members.map((member) => (
            <li key={member.did}>
              {initialsAvatar(initialsFromName(member.handle), "ink")}
              <span>
                <strong>@{member.handle.replace(/^@/, "")}</strong>
                {member.isAdmin ? <small>Administrator</small> : <small>Member</small>}
              </span>
              {canRemove && member.did !== viewerDid ? (
                <button
                  type="button"
                  className="member-remove"
                  disabled={pendingKey !== null}
                  onClick={() => void removeMember(member)}
                >
                  {pendingKey === member.did ? "Removing…" : "Remove"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canInvite && !loading ? (
        <div className="invite-panel">
          <h3>Invite a member</h3>
          {inviteContacts.length > 0 ? (
            <ul className="invite-contacts">
              {inviteContacts.map((contact) => (
                <li key={contact.id}>
                  <button
                    type="button"
                    disabled={pendingKey !== null}
                    onClick={() => void invite(contact.handle || contact.did || "", contact.id)}
                  >
                    {pendingKey === contact.id ? "Inviting…" : `Invite ${contact.name}`}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No contacts left to invite from the messenger list.</p>
          )}
          <form
            className="invite-handle"
            onSubmit={(event) => {
              event.preventDefault();
              if (handle.trim()) void invite(handle.trim(), "handle");
            }}
          >
            <label htmlFor="invite-handle">Bluesky handle</label>
            <input
              id="invite-handle"
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              placeholder="name.bsky.social"
            />
            <button type="submit" disabled={pendingKey !== null || !handle.trim()}>
              {pendingKey === "handle" ? "Inviting…" : "Invite handle"}
            </button>
          </form>
          {status ? <p className="muted">{status}</p> : null}
        </div>
      ) : !loading ? (
        <p className="muted">Only a group administrator can invite members.</p>
      ) : null}
    </ModalDialog>
  );
}

export function ShareMomentModal({
  group,
  onClose,
  onShared,
}: Readonly<{
  group: FamilyGroup;
  onClose: () => void;
  onShared: () => Promise<void>;
}>) {
  const [caption, setCaption] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function choosePhoto(file: File | null) {
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : null;
    });
    setPhoto(file);
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!caption.trim() && !photo) {
      setError("Write a caption or add a photo.");
      return;
    }
    setPending(true);
    setError(null);
    const data = new FormData();
    data.set("group", group.did);
    data.set("caption", caption.trim());
    if (photo) data.set("photo", photo);
    try {
      await readJson(await fetch("/api/family/feed", { method: "POST", body: data }));
      await onShared();
      onClose();
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "Could not share that moment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ModalDialog className="modal-card" labelledBy="share-heading" onClose={onClose}>
      <form className="share-form" onSubmit={(event) => void onSubmit(event)}>
        <header className="modal-head">
          <h2 id="share-heading">Share a moment</h2>
          <button type="button" className="modal-close" onClick={onClose}>
            Close
          </button>
        </header>
        {error ? <p className="login-error">{error}</p> : null}
        <label htmlFor="moment-caption">Moment</label>
        <textarea
          id="moment-caption"
          rows={3}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          placeholder={`Share a moment in ${group.name}`}
        />
        <label className="photo-picker" htmlFor="moment-photo">
          Add a photo
        </label>
        <input
          id="moment-photo"
          type="file"
          accept="image/*"
          onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
        />
        {preview ? (
          <span data-testid="photo-preview">
            <LoadingPhoto className="share-preview" src={preview} alt="Preview" />
          </span>
        ) : null}
        <button type="submit" disabled={pending}>
          {pending ? "Sharing…" : "Post"}
        </button>
      </form>
    </ModalDialog>
  );
}

export function PhotoLightbox({
  src,
  alt,
  onClose,
}: Readonly<{
  src: string;
  alt: string;
  onClose: () => void;
}>) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  function zoomBy(delta: number) {
    setScale((current) => Math.min(4, Math.max(1, current + delta)));
  }

  function onWheel(event: ReactWheelEvent<HTMLButtonElement>) {
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 0.2 : -0.2);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    setOffset({
      x: drag.current.ox + event.clientX - drag.current.x,
      y: drag.current.oy + event.clientY - drag.current.y,
    });
  }

  function onPointerUp() {
    drag.current = null;
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const step = 24;
    if (event.key === "ArrowLeft") setOffset((current) => ({ ...current, x: current.x - step }));
    if (event.key === "ArrowRight") setOffset((current) => ({ ...current, x: current.x + step }));
    if (event.key === "ArrowUp") setOffset((current) => ({ ...current, y: current.y - step }));
    if (event.key === "ArrowDown") setOffset((current) => ({ ...current, y: current.y + step }));
    if (event.key === "+" || event.key === "=") zoomBy(0.2);
    if (event.key === "-" || event.key === "_") zoomBy(-0.2);
  }

  return (
    <ModalDialog
      className="lightbox"
      label="Photo"
      testId="photo-lightbox"
      onClose={onClose}
    >
      <button type="button" className="modal-close lightbox-close" onClick={onClose}>
        Close
      </button>
      <button
        type="button"
        className="lightbox-stage"
        data-testid="photo-lightbox-stage"
        aria-label="Zoom and pan photo"
        onClick={(event) => event.stopPropagation()}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span
          className="lightbox-photo"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
        >
          <LoadingPhoto className="lightbox-photo-img" src={src} alt={alt} />
        </span>
      </button>
    </ModalDialog>
  );
}

export function MomentModal({
  moment,
  focusComment,
  onClose,
  onComment,
  onOpenPhoto,
}: Readonly<{
  moment: Moment;
  focusComment: boolean;
  onClose: () => void;
  onComment: (text: string) => Promise<void>;
  onOpenPhoto: (src: string, alt: string) => void;
}>) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!focusComment) return;
    const frame = window.requestAnimationFrame(() => commentRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [focusComment, moment.id]);

  async function submitComment(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (!value || pending) return;
    setPending(true);
    setError(null);
    setText("");
    try {
      await onComment(value);
    } catch (commentError) {
      setText(value);
      setError(commentError instanceof Error ? commentError.message : "Could not post that comment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ModalDialog
      className="modal-card moment-modal"
      labelledBy="moment-heading"
      testId="moment-modal"
      onClose={onClose}
    >
      <header className="modal-head">
        <h2 id="moment-heading">{moment.author}</h2>
        <button type="button" className="modal-close" onClick={onClose}>
          Close
        </button>
      </header>
      <p className="muted">{moment.when}</p>
      {moment.photoUrl ? (
        <button
          type="button"
          className="moment-photo-button"
          onClick={() => onOpenPhoto(moment.photoUrl as string, moment.photoLabel)}
        >
          <LoadingPhoto className="moment-photo-img" src={moment.photoUrl} alt={moment.photoLabel} />
        </button>
      ) : null}
      <p>{moment.caption}</p>
      {error ? <p className="login-error">{error}</p> : null}
      <section className="comment-list" aria-label="Comments" data-testid="comment-list">
        {moment.comments.length === 0 ? <p className="muted">No comments yet.</p> : null}
        {moment.comments.map((comment) => (
          <article key={comment.id} className={`comment-item ${comment.id.startsWith("pending-") ? "is-pending" : ""}`}>
            <strong>{comment.author}</strong>
            <small>{comment.when}</small>
            <p>{comment.text}</p>
          </article>
        ))}
      </section>
      <form className="comment-composer" onSubmit={(event) => void submitComment(event)}>
        <label className="sr-only" htmlFor="moment-comment">
          Comment
        </label>
        <textarea
          id="moment-comment"
          ref={commentRef}
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Write a comment"
          disabled={pending}
        />
        <button type="submit" disabled={pending}>
          {pending ? "Posting…" : "Comment"}
        </button>
      </form>
    </ModalDialog>
  );
}

export function MomentCard({
  moment,
  showGroup,
  onOpen,
  onOpenPhoto,
  onReact,
}: Readonly<{
  moment: Moment;
  showGroup: boolean;
  onOpen: (focusComment: boolean) => void;
  onOpenPhoto: (src: string, alt: string) => void;
  onReact: (emoji: string | null) => void;
}>) {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <article className="moment-card" data-testid="moment-card">
      <button type="button" className="moment-open" onClick={() => onOpen(false)}>
        <header>
          {initialsAvatar(initialsFromName(moment.author), "ink")}
          <div>
            <strong>{moment.author}</strong>
            <small>
              {moment.when}
              {showGroup ? ` · ${moment.groupName}` : ""}
            </small>
          </div>
        </header>
        <p>{moment.caption}</p>
      </button>
      {moment.photoUrl ? (
        <button
          type="button"
          className="moment-photo-button"
          onClick={() => onOpenPhoto(moment.photoUrl as string, moment.photoLabel)}
        >
          <LoadingPhoto className="moment-photo-img" src={moment.photoUrl} alt={moment.photoLabel} />
        </button>
      ) : null}
      <div className="moment-actions">
        <div className="reaction-bar">
          <button
            type="button"
            className={`reaction-toggle ${moment.viewerReaction ? "" : "is-empty"}`}
            aria-expanded={pickerOpen}
            aria-label={moment.viewerReaction ? `Your reaction ${moment.viewerReaction}` : "Add reaction"}
            onClick={() => setPickerOpen((open) => !open)}
          >
            {moment.viewerReaction ?? <AddReactionIcon />}
          </button>
          {moment.reactions.map((reaction) => (
            <button
              key={reaction.emoji}
              type="button"
              className={`reaction-chip ${reaction.mine ? "is-mine" : ""}`}
              onClick={() => onReact(reaction.mine ? null : reaction.emoji)}
            >
              {reaction.emoji} {reaction.count}
            </button>
          ))}
          {pickerOpen ? (
            <fieldset className="emoji-picker">
              <legend className="sr-only">Choose a reaction</legend>
              {REACTION_CHOICES.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onReact(emoji);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </fieldset>
          ) : null}
        </div>
        <button
          type="button"
          className="comment-toggle"
          onClick={() => onOpen(true)}
        >
          Comment{moment.comments.length ? ` · ${moment.comments.length}` : ""}
        </button>
      </div>
    </article>
  );
}

export type { OpenMoment };
