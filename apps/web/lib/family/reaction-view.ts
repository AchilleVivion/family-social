import type { Moment, MomentComment, MomentReaction } from "./types";

function sortReactions(reactions: MomentReaction[]): MomentReaction[] {
  return [...reactions].sort(
    (left, right) => right.count - left.count || left.emoji.localeCompare(right.emoji),
  );
}

export function applyViewerReaction(moment: Moment, emoji: string | null): Moment {
  if (moment.viewerReaction === emoji) return moment;

  const counts = new Map(
    moment.reactions.map((reaction) => [reaction.emoji, { ...reaction }]),
  );

  if (moment.viewerReaction) {
    const previous = counts.get(moment.viewerReaction);
    if (previous) {
      previous.count -= 1;
      previous.mine = false;
      if (previous.count <= 0) counts.delete(moment.viewerReaction);
    }
  }

  if (emoji) {
    const next = counts.get(emoji) ?? { emoji, count: 0, mine: false };
    next.count += 1;
    next.mine = true;
    counts.set(emoji, next);
  }

  return {
    ...moment,
    reactions: sortReactions([...counts.values()]),
    viewerReaction: emoji,
  };
}

export function appendMomentComment(moment: Moment, comment: MomentComment): Moment {
  return {
    ...moment,
    comments: [...moment.comments, comment],
  };
}
