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
import { usePreferences } from "@/components/preferences";
import { initialsFromName } from "@/lib/family/time";
import {
  completeHandleInput,
  displayHandle,
  storedConversationName,
} from "@/lib/atproto/handle";
import {
  GRAIN_PHOTO_MAX_BYTES,
  GROUP_ICON_MAX_BYTES,
  PhotoPrepareError,
  PhotoStillTooLargeError,
  formatMegabytes,
  photoNeedsCompression,
  preparePhotoForUpload,
} from "@/lib/photo-upload";
import {
  PHOTO_PAN_STEP,
  PHOTO_ZOOM_STEP,
  RESET_ZOOM,
  distanceBetween,
  midpoint,
  panFromStart,
  panPhoto,
  photoTransform,
  pinchFromStart,
  zoomPhoto,
  type Point,
  type ZoomView,
} from "@/lib/photo-zoom";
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
  const { t } = usePreferences();

  return (
    <span className={`photo-frame ${loaded ? "is-loaded" : ""}`}>
      {!loaded && !failed ? (
        <span className="photo-placeholder" data-testid="photo-loading" aria-hidden="true" />
      ) : null}
      {failed ? <span className="photo-placeholder is-failed">{t("photoUnavailable")}</span> : null}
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
  const { t } = usePreferences();
  return (
    <div className="feed-placeholder" data-testid="feed-loading" aria-busy="true" aria-live="polite">
      <p className="muted">{t("loadingMoments")}</p>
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

function photoPrepareMessage(
  error: unknown,
  t: (
    key: "photoStillTooLarge" | "couldNotPreparePhoto",
    vars?: Record<string, string | number>,
  ) => string,
): string | null {
  if (error instanceof PhotoStillTooLargeError) {
    return t("photoStillTooLarge", { limit: formatMegabytes(error.maxBytes) });
  }
  if (error instanceof PhotoPrepareError) return t("couldNotPreparePhoto");
  return null;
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
  embedded = false,
}: Readonly<{
  group: FamilyGroup;
  contacts: Conversation[];
  viewerDid: string;
  onClose: () => void;
  onRemoved?: () => void;
  onMemberCount?: (count: number) => void;
  embedded?: boolean;
}>) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [canInvite, setCanInvite] = useState(Boolean(group.viewerCanInvite || group.viewerIsAdmin));
  const [canRemove, setCanRemove] = useState(Boolean(group.viewerIsAdmin));
  const [handle, setHandle] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { t } = usePreferences();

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
          setError(loadError instanceof Error ? loadError.message : t("couldNotLoadMembers"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [group.did, t]);

  async function invite(target: string, key: string) {
    setPendingKey(key);
    setError(null);
    setStatus(t("inviting"));
    try {
      await readJson(
        await fetch("/api/family/invite", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ group: group.did, handle: target }),
        }),
      );
      setHandle("");
      setStatus(t("inviteSent", { name: displayHandle(target) }));
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : t("couldNotInvite"));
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
        removeError instanceof Error ? removeError.message : t("couldNotRemoveMember"),
      );
    } finally {
      setPendingKey(null);
    }
  }

  const memberDids = new Set(members.map((member) => member.did));
  const inviteContacts = contacts.filter(
    (contact) => contact.kind === "contact" && contact.did && !memberDids.has(contact.did),
  );

  const body = (
    <>
      {embedded ? null : (
        <header className="modal-head">
          <h2 id="members-heading">{t("membersOf", { name: group.name })}</h2>
          <button type="button" className="modal-close" onClick={onClose}>
            {t("close")}
          </button>
        </header>
      )}
      {error ? <p className="login-error">{error}</p> : null}
      {pendingKey?.startsWith("did:") ? (
        <p className="muted" data-testid="member-removing">
          {t("removing")}
        </p>
      ) : null}
      {loading ? (
        <ListPlaceholder label={t("loadingMembers")} />
      ) : (
        <ul className="member-list" data-testid="member-list">
          {members.map((member) => (
            <li key={member.did}>
              {initialsAvatar(initialsFromName(member.handle), "ink")}
              <span>
                <strong>@{displayHandle(member.handle.replace(/^@/, ""))}</strong>
                {member.isAdmin ? <small>{t("administrator")}</small> : <small>{t("member")}</small>}
              </span>
              {canRemove && member.did !== viewerDid ? (
                <button
                  type="button"
                  className="member-remove"
                  disabled={pendingKey !== null}
                  onClick={() => void removeMember(member)}
                >
                  {pendingKey === member.did ? t("removing") : t("remove")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canInvite && !loading ? (
        <div className="invite-panel">
          <h3>{t("inviteMember")}</h3>
          {inviteContacts.length > 0 ? (
            <ul className="invite-contacts">
              {inviteContacts.map((contact) => (
                <li key={contact.id}>
                  <button
                    type="button"
                    disabled={pendingKey !== null}
                    onClick={() => void invite(contact.handle || contact.did || "", contact.id)}
                  >
                    {pendingKey === contact.id ? t("inviting") : t("inviteNamed", { name: displayHandle(contact.name) })}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t("noContactsToInvite")}</p>
          )}
          <form
            className="invite-handle"
            onSubmit={(event) => {
              event.preventDefault();
              if (handle.trim()) void invite(completeHandleInput(handle), "handle");
            }}
          >
            <label htmlFor="invite-handle">{t("blueskyHandle")}</label>
            <input
              id="invite-handle"
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              placeholder="name"
            />
            <button type="submit" disabled={pendingKey !== null || !handle.trim()}>
              {pendingKey === "handle" ? t("inviting") : t("inviteHandle")}
            </button>
          </form>
          {status ? <p className="muted">{status}</p> : null}
        </div>
      ) : !loading ? (
        <p className="muted">{t("adminOnlyInvite")}</p>
      ) : null}
    </>
  );

  if (embedded) return body;
  return (
    <ModalDialog className="modal-card" labelledBy="members-heading" onClose={onClose}>
      {body}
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
  const [preparing, setPreparing] = useState(false);
  const { t } = usePreferences();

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
      setError(t("shareNeedContent"));
      return;
    }
    setPending(true);
    setPreparing(Boolean(photo && photoNeedsCompression(photo.size, GRAIN_PHOTO_MAX_BYTES)));
    setError(null);
    try {
      const uploadPhoto = photo
        ? await preparePhotoForUpload(photo, { maxBytes: GRAIN_PHOTO_MAX_BYTES })
        : null;
      setPreparing(false);
      const data = new FormData();
      data.set("group", group.did);
      data.set("caption", caption.trim());
      if (uploadPhoto) data.set("photo", uploadPhoto);
      await readJson(await fetch("/api/family/feed", { method: "POST", body: data }));
      await onShared();
      onClose();
    } catch (shareError) {
      setError(
        photoPrepareMessage(shareError, t) ??
          (shareError instanceof Error ? shareError.message : t("couldNotShare")),
      );
    } finally {
      setPreparing(false);
      setPending(false);
    }
  }

  return (
    <ModalDialog className="modal-card" labelledBy="share-heading" onClose={onClose}>
      <form className="share-form" onSubmit={(event) => void onSubmit(event)}>
        <header className="modal-head">
          <h2 id="share-heading">{t("shareMomentTitle")}</h2>
          <button type="button" className="modal-close" onClick={onClose}>
            {t("close")}
          </button>
        </header>
        {error ? <p className="login-error">{error}</p> : null}
        <label htmlFor="moment-caption">{t("moment")}</label>
        <textarea
          id="moment-caption"
          rows={3}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          placeholder={t("shareInGroup", { name: group.name })}
        />
        <label className="photo-picker" htmlFor="moment-photo">
          {t("addPhoto")}
        </label>
        <input
          id="moment-photo"
          type="file"
          accept="image/*"
          disabled={pending}
          onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
        />
        {preview ? (
          <span data-testid="photo-preview">
            <LoadingPhoto className="share-preview" src={preview} alt={t("preview")} />
          </span>
        ) : null}
        <button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? (preparing ? t("preparingPhoto") : t("sharing")) : t("post")}
        </button>
      </form>
    </ModalDialog>
  );
}

type PhotoGesture =
  | { kind: "pan"; start: Point; view: ZoomView }
  | {
      kind: "pinch";
      startDistance: number;
      startMid: Point;
      startScale: number;
      view: ZoomView;
    };

export function PhotoLightbox({
  src,
  alt,
  onClose,
}: Readonly<{
  src: string;
  alt: string;
  onClose: () => void;
}>) {
  const [view, setView] = useState<ZoomView>(RESET_ZOOM);
  const viewRef = useRef<ZoomView>(RESET_ZOOM);
  const photoRef = useRef<HTMLSpanElement>(null);
  const stageRef = useRef<HTMLButtonElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<PhotoGesture | null>(null);
  const { t } = usePreferences();

  function commit(next: ZoomView) {
    viewRef.current = next;
    if (photoRef.current) photoRef.current.style.transform = photoTransform(next);
    setView(next);
  }

  function syncGesture() {
    const points = [...pointers.current.values()];
    if (points.length >= 2) {
      gesture.current = {
        kind: "pinch",
        startDistance: distanceBetween(points[0], points[1]),
        startMid: midpoint(points[0], points[1]),
        startScale: viewRef.current.scale,
        view: viewRef.current,
      };
      return;
    }
    if (points.length === 1) {
      gesture.current = { kind: "pan", start: points[0], view: viewRef.current };
      return;
    }
    gesture.current = null;
  }

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const blockBrowserGesture = (event: TouchEvent) => {
      event.preventDefault();
    };
    node.addEventListener("touchmove", blockBrowserGesture, { passive: false });
    node.addEventListener("gesturestart", blockBrowserGesture as EventListener, { passive: false });
    return () => {
      node.removeEventListener("touchmove", blockBrowserGesture);
      node.removeEventListener("gesturestart", blockBrowserGesture as EventListener);
    };
  }, []);

  function onWheel(event: ReactWheelEvent<HTMLButtonElement>) {
    event.preventDefault();
    commit(zoomPhoto(viewRef.current, event.deltaY < 0 ? PHOTO_ZOOM_STEP : -PHOTO_ZOOM_STEP));
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.focus();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic test events may not own a capturable pointer.
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    syncGesture();
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    if (gesture.current.kind === "pinch" && points.length >= 2) {
      commit(
        pinchFromStart(
          gesture.current.view,
          gesture.current.startDistance,
          gesture.current.startMid,
          points[0],
          points[1],
          gesture.current.startScale,
        ),
      );
      return;
    }
    if (gesture.current.kind === "pan" && points.length === 1) {
      commit(panFromStart(gesture.current.view, gesture.current.start, points[0]));
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    pointers.current.delete(event.pointerId);
    syncGesture();
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowLeft") commit(panPhoto(viewRef.current, -PHOTO_PAN_STEP, 0));
    if (event.key === "ArrowRight") commit(panPhoto(viewRef.current, PHOTO_PAN_STEP, 0));
    if (event.key === "ArrowUp") commit(panPhoto(viewRef.current, 0, -PHOTO_PAN_STEP));
    if (event.key === "ArrowDown") commit(panPhoto(viewRef.current, 0, PHOTO_PAN_STEP));
    if (event.key === "+" || event.key === "=") commit(zoomPhoto(viewRef.current, PHOTO_ZOOM_STEP));
    if (event.key === "-" || event.key === "_") commit(zoomPhoto(viewRef.current, -PHOTO_ZOOM_STEP));
  }

  return (
    <ModalDialog
      className="lightbox"
      label={t("photo")}
      testId="photo-lightbox"
      onClose={onClose}
    >
      <button type="button" className="modal-close lightbox-close" onClick={onClose}>
        {t("close")}
      </button>
      <button
        ref={stageRef}
        type="button"
        className="lightbox-stage"
        data-testid="photo-lightbox-stage"
        aria-label={t("zoomPanPhoto")}
        onClick={(event) => event.stopPropagation()}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span
          ref={photoRef}
          className="lightbox-photo"
          data-testid="photo-lightbox-photo"
          data-scale={view.scale}
          data-offset-x={view.x}
          data-offset-y={view.y}
          style={{ transform: photoTransform(view) }}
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
  const { t } = usePreferences();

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
      setError(commentError instanceof Error ? commentError.message : t("couldNotComment"));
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
        <h2 id="moment-heading">{displayHandle(moment.author)}</h2>
        <button type="button" className="modal-close" onClick={onClose}>
          {t("close")}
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
      <section className="comment-list" aria-label={t("comments")} data-testid="comment-list">
        {moment.comments.length === 0 ? <p className="muted">{t("noComments")}</p> : null}
        {moment.comments.map((comment) => (
          <article key={comment.id} className={`comment-item ${comment.id.startsWith("pending-") ? "is-pending" : ""}`}>
            <strong>{displayHandle(comment.author)}</strong>
            <small>{comment.when}</small>
            <p>{comment.text}</p>
          </article>
        ))}
      </section>
      <form className="comment-composer" onSubmit={(event) => void submitComment(event)}>
        <label className="sr-only" htmlFor="moment-comment">
          {t("comment")}
        </label>
        <textarea
          id="moment-comment"
          ref={commentRef}
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("writeComment")}
          disabled={pending}
        />
        <button type="submit" disabled={pending}>
          {pending ? t("posting") : t("comment")}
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
  const { t } = usePreferences();

  return (
    <article className="moment-card" data-testid="moment-card">
      <button type="button" className="moment-open" onClick={() => onOpen(false)}>
        <header>
          {initialsAvatar(initialsFromName(moment.author), "ink")}
          <div>
            <strong>{displayHandle(moment.author)}</strong>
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
            aria-label={
              moment.viewerReaction
                ? t("yourReaction", { emoji: moment.viewerReaction })
                : t("addReaction")
            }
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
              <legend className="sr-only">{t("chooseReaction")}</legend>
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
          {t("comment")}
          {moment.comments.length ? ` · ${moment.comments.length}` : ""}
        </button>
      </div>
    </article>
  );
}

const CONVERSATION_ICONS = ["🏠", "👨‍👩‍👧", "💬", "🌟", "📷", "🎉", "❤️", "🍀"];

export function ConversationSettingsModal({
  conversation,
  group,
  contacts,
  viewerDid,
  onClose,
  onSaved,
  onRemovedGroup,
  onLeftGroup,
  onRemovedContact,
  onOptimisticLeave,
  onOptimisticRemoveContact,
  onRestoreLists,
  onMembersChanged,
}: Readonly<{
  conversation: Conversation;
  group: FamilyGroup | null;
  contacts: Conversation[];
  viewerDid: string;
  onClose: () => void;
  onSaved: (next: { name: string; icon?: string }) => Promise<void> | void;
  onRemovedGroup?: () => Promise<void> | void;
  onLeftGroup?: () => Promise<void> | void;
  onRemovedContact?: () => Promise<void> | void;
  onOptimisticLeave?: () => void;
  onOptimisticRemoveContact?: () => void;
  onRestoreLists?: () => void;
  onMembersChanged?: () => void;
}>) {
  const { t } = usePreferences();
  const [name, setName] = useState(displayHandle(conversation.name));
  const [icon, setIcon] = useState(conversation.icon ?? "");
  const [avatar, setAvatar] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removingContact, setRemovingContact] = useState(false);
  const isGroup = conversation.kind !== "contact";
  const groupDid = group?.did ?? conversation.groupDid;
  const viewerIsAdmin = Boolean(group?.viewerIsAdmin ?? conversation.viewerIsAdmin);
  const canRemoveGroup = Boolean(isGroup && groupDid && viewerIsAdmin);
  const canLeaveGroup = Boolean(isGroup && groupDid && !viewerIsAdmin);
  const canRemoveContact = conversation.kind === "contact" && Boolean(conversation.did);

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setPreparing(Boolean(avatar && photoNeedsCompression(avatar.size, GROUP_ICON_MAX_BYTES)));
    setError(null);
    const previous = { name: conversation.name, icon: conversation.icon };
    const nextName = storedConversationName(name, conversation.name);
    void onSaved({ name: nextName, icon: icon || undefined });
    try {
      const uploadAvatar = avatar
        ? await preparePhotoForUpload(avatar, { maxBytes: GROUP_ICON_MAX_BYTES })
        : null;
      setPreparing(false);
      const data = new FormData();
      data.set("chat", conversation.id);
      data.set("name", nextName);
      data.set("icon", icon);
      if (uploadAvatar) data.set("avatar", uploadAvatar);
      await readJson(await fetch("/api/family/conversation", { method: "POST", body: data }));
      await onSaved({ name: nextName, icon: icon || undefined });
      onClose();
    } catch (saveError) {
      void onSaved(previous);
      setError(
        photoPrepareMessage(saveError, t) ??
          (saveError instanceof Error ? saveError.message : t("couldNotSaveConversation")),
      );
    } finally {
      setPreparing(false);
      setPending(false);
    }
  }

  async function removeGroup() {
    if (!groupDid || !window.confirm(t("confirmRemoveGroup"))) return;
    setRemoving(true);
    setError(null);
    try {
      await readJson(
        await fetch(`/api/family/groups?group=${encodeURIComponent(groupDid)}`, {
          method: "DELETE",
        }),
      );
      await onRemovedGroup?.();
      onClose();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : t("couldNotRemoveGroup"));
    } finally {
      setRemoving(false);
    }
  }

  async function leaveThisGroup() {
    if (!groupDid || !window.confirm(t("confirmLeaveGroup"))) return;
    setLeaving(true);
    setError(null);
    onOptimisticLeave?.();
    try {
      await readJson(
        await fetch(
          `/api/family/groups?group=${encodeURIComponent(groupDid)}&leave=1`,
          { method: "DELETE" },
        ),
      );
      await onLeftGroup?.();
      onClose();
    } catch (leaveError) {
      onRestoreLists?.();
      setError(leaveError instanceof Error ? leaveError.message : t("couldNotLeaveGroup"));
    } finally {
      setLeaving(false);
    }
  }

  async function removeThisContact() {
    if (!conversation.did || !window.confirm(t("confirmRemoveContact"))) return;
    setRemovingContact(true);
    setError(null);
    onOptimisticRemoveContact?.();
    try {
      await readJson(
        await fetch(`/api/family/contacts?did=${encodeURIComponent(conversation.did)}`, {
          method: "DELETE",
        }),
      );
      await onRemovedContact?.();
      onClose();
    } catch (removeError) {
      onRestoreLists?.();
      setError(
        removeError instanceof Error ? removeError.message : t("couldNotRemoveContact"),
      );
    } finally {
      setRemovingContact(false);
    }
  }

  return (
    <ModalDialog
      className="modal-card"
      labelledBy="conversation-settings-heading"
      testId="conversation-settings-modal"
      onClose={onClose}
    >
      <form className="share-form" onSubmit={(event) => void save(event)}>
        <header className="modal-head">
          <h2 id="conversation-settings-heading">{t("conversationSettings")}</h2>
          <button type="button" className="modal-close" onClick={onClose}>
            {t("close")}
          </button>
        </header>
        {error ? <p className="login-error">{error}</p> : null}
        <label htmlFor="conversation-name">{t("conversationName")}</label>
        <input
          id="conversation-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <fieldset className="icon-picker">
          <legend>{t("conversationIcon")}</legend>
          {CONVERSATION_ICONS.map((choice) => (
            <button
              key={choice}
              type="button"
              className={icon === choice ? "is-selected" : ""}
              aria-pressed={icon === choice}
              onClick={() => setIcon(choice)}
            >
              {choice}
            </button>
          ))}
        </fieldset>
        {isGroup && group?.viewerIsAdmin ? (
          <>
            <label className="photo-picker" htmlFor="conversation-avatar">
              {t("addPhotoIcon")}
            </label>
            <input
              id="conversation-avatar"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={pending}
              onChange={(event) => setAvatar(event.target.files?.[0] ?? null)}
            />
          </>
        ) : null}
        <button type="submit" disabled={pending || !name.trim()} aria-busy={pending}>
          {pending ? (preparing ? t("preparingPhoto") : t("saving")) : t("saveConversation")}
        </button>
      </form>
      {isGroup && group ? (
        <MembersPanel
          group={group}
          contacts={contacts}
          viewerDid={viewerDid}
          onRemoved={onMembersChanged}
        />
      ) : null}
      {canRemoveGroup ? (
        <div className="danger-panel">
          <p className="muted">{t("removeGroupHelp")}</p>
          <button
            type="button"
            className="danger-button"
            disabled={removing}
            onClick={() => void removeGroup()}
          >
            {removing ? t("removing") : t("removeGroup")}
          </button>
        </div>
      ) : null}
      {canLeaveGroup ? (
        <div className="danger-panel">
          <p className="muted">{t("leaveGroupHelp")}</p>
          <button
            type="button"
            className="danger-button"
            data-testid="leave-group"
            disabled={leaving}
            onClick={() => void leaveThisGroup()}
          >
            {leaving ? t("leaving") : t("leaveGroup")}
          </button>
        </div>
      ) : null}
      {canRemoveContact ? (
        <div className="danger-panel">
          <p className="muted">{t("removeContactHelp")}</p>
          <button
            type="button"
            className="danger-button"
            data-testid="remove-contact"
            disabled={removingContact}
            onClick={() => void removeThisContact()}
          >
            {removingContact ? t("removing") : t("removeContact")}
          </button>
        </div>
      ) : null}
    </ModalDialog>
  );
}

function MembersPanel({
  group,
  contacts,
  viewerDid,
  onRemoved,
}: Readonly<{
  group: FamilyGroup;
  contacts: Conversation[];
  viewerDid: string;
  onRemoved?: () => void;
}>) {
  const { t } = usePreferences();
  return (
    <section className="conversation-members" data-testid="conversation-members">
      <h3>{t("members")}</h3>
      <MembersModalBody
        group={group}
        contacts={contacts}
        viewerDid={viewerDid}
        onRemoved={onRemoved}
      />
    </section>
  );
}

function MembersModalBody({
  group,
  contacts,
  viewerDid,
  onRemoved,
  onMemberCount,
}: Readonly<{
  group: FamilyGroup;
  contacts: Conversation[];
  viewerDid: string;
  onRemoved?: () => void;
  onMemberCount?: (count: number) => void;
}>) {
  return (
    <MembersModal
      group={group}
      contacts={contacts}
      viewerDid={viewerDid}
      onClose={() => undefined}
      onRemoved={onRemoved}
      onMemberCount={onMemberCount}
      embedded
    />
  );
}

export type { OpenMoment };
