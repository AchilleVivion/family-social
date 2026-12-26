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

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

function ModalDialog({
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
    if (!node.open) node.showModal();
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    node.addEventListener("cancel", onCancel);
    return () => node.removeEventListener("cancel", onCancel);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      aria-label={label}
      data-testid={testId}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

export function MembersModal({
  group,
  contacts,
  onClose,
}: Readonly<{
  group: FamilyGroup;
  contacts: Conversation[];
  onClose: () => void;
}>) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [canInvite, setCanInvite] = useState(Boolean(group.viewerCanInvite || group.viewerIsAdmin));
  const [handle, setHandle] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/family/members?group=${encodeURIComponent(group.did)}`)
      .then((response) =>
        readJson<{ members: GroupMember[]; viewerCanInvite: boolean }>(response),
      )
      .then((data) => {
        if (cancelled) return;
        setMembers(data.members);
        setCanInvite(data.viewerCanInvite);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Could not load members.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [group.did]);

  async function invite(target: string) {
    setPending(true);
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
      setPending(false);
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
      <ul className="member-list" data-testid="member-list">
        {members.map((member) => (
          <li key={member.did}>
            {initialsAvatar(initialsFromName(member.handle), "ink")}
            <span>
              <strong>@{member.handle.replace(/^@/, "")}</strong>
              {member.isAdmin ? <small>Administrator</small> : <small>Member</small>}
            </span>
          </li>
        ))}
      </ul>
      {canInvite ? (
        <div className="invite-panel">
          <h3>Invite a member</h3>
          {inviteContacts.length > 0 ? (
            <ul className="invite-contacts">
              {inviteContacts.map((contact) => (
                <li key={contact.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void invite(contact.handle || contact.did || "")}
                  >
                    Invite {contact.name}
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
              if (handle.trim()) void invite(handle.trim());
            }}
          >
            <label htmlFor="invite-handle">Bluesky handle</label>
            <input
              id="invite-handle"
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              placeholder="name.bsky.social"
            />
            <button type="submit" disabled={pending || !handle.trim()}>
              {pending ? "Inviting…" : "Invite handle"}
            </button>
          </form>
          {status ? <p className="muted">{status}</p> : null}
        </div>
      ) : (
        <p className="muted">Only a group administrator can invite members.</p>
      )}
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
          // eslint-disable-next-line @next/next/no-img-element
          <img className="share-preview" src={preview} alt="Preview" data-testid="photo-preview" />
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          draggable={false}
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
        />
      </button>
    </ModalDialog>
  );
}

export function MomentModal({
  moment,
  focusComment,
  onClose,
  onChanged,
  onOpenPhoto,
}: Readonly<{
  moment: Moment;
  focusComment: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpenPhoto: (src: string, alt: string) => void;
}>) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!focusComment) return;
    const frame = window.requestAnimationFrame(() => commentRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [focusComment, moment.id]);

  async function submitComment(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    try {
      await readJson(
        await fetch("/api/family/comment", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ group: moment.groupDid, moment: moment.id, text: value }),
        }),
      );
      setText("");
      await onChanged();
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : "Could not post that comment.");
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="moment-photo-img" src={moment.photoUrl} alt={moment.photoLabel} />
        </button>
      ) : null}
      <p>{moment.caption}</p>
      {error ? <p className="login-error">{error}</p> : null}
      <section className="comment-list" aria-label="Comments" data-testid="comment-list">
        {moment.comments.length === 0 ? <p className="muted">No comments yet.</p> : null}
        {moment.comments.map((comment) => (
          <article key={comment.id} className="comment-item">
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
        />
        <button type="submit">Comment</button>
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="moment-photo-img" src={moment.photoUrl} alt={moment.photoLabel} />
        </button>
      ) : null}
      <div className="moment-actions">
        <div className="reaction-bar">
          <button
            type="button"
            className="reaction-toggle"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((open) => !open)}
          >
            {moment.viewerReaction ?? "React"}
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
            <div className="emoji-picker" role="group" aria-label="Choose a reaction">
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
            </div>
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
