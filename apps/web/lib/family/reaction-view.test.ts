import { describe, expect, it } from "vitest";
import { appendMomentComment, applyViewerReaction } from "./reaction-view";
import type { Moment } from "./types";

const moment: Moment = {
  id: "m1",
  groupDid: "did:plc:family",
  groupName: "The Family",
  author: "alex",
  authorDid: "did:plc:alex",
  caption: "Pie",
  when: "Today",
  photoUrl: null,
  photoLabel: "Pie",
  createdAt: "2026-12-26T10:00:00.000Z",
  comments: [],
  reactions: [{ emoji: "❤️", count: 1, mine: false }],
  viewerReaction: null,
};

describe("applyViewerReaction", () => {
  it("adds the viewer emoji immediately", () => {
    const next = applyViewerReaction(moment, "😂");
    expect(next.viewerReaction).toBe("😂");
    expect(next.reactions).toEqual([
      { emoji: "❤️", count: 1, mine: false },
      { emoji: "😂", count: 1, mine: true },
    ]);
  });

  it("moves the viewer from one emoji to another", () => {
    const reacted = applyViewerReaction(moment, "❤️");
    const moved = applyViewerReaction(reacted, "😂");
    expect(moved.viewerReaction).toBe("😂");
    expect(moved.reactions).toEqual([
      { emoji: "❤️", count: 1, mine: false },
      { emoji: "😂", count: 1, mine: true },
    ]);
  });

  it("clears the viewer reaction", () => {
    const reacted = applyViewerReaction(moment, "❤️");
    expect(applyViewerReaction(reacted, null)).toEqual(moment);
  });

  it("leaves the moment unchanged when the same emoji is chosen again", () => {
    const reacted = applyViewerReaction(
      { ...moment, reactions: [{ emoji: "❤️", count: 1, mine: true }], viewerReaction: "❤️" },
      "❤️",
    );
    expect(reacted.viewerReaction).toBe("❤️");
    expect(reacted.reactions).toEqual([{ emoji: "❤️", count: 1, mine: true }]);
  });

  it("drops a reaction whose last count was the viewer", () => {
    const onlyMine: Moment = {
      ...moment,
      reactions: [{ emoji: "❤️", count: 1, mine: true }],
      viewerReaction: "❤️",
    };
    expect(applyViewerReaction(onlyMine, null).reactions).toEqual([]);
  });
});

describe("appendMomentComment", () => {
  it("adds a comment to the moment", () => {
    const next = appendMomentComment(moment, {
      id: "c1",
      author: "alex",
      authorDid: "did:plc:alex",
      text: "On my way.",
      when: "Just now",
      createdAt: "2026-12-26T10:01:00.000Z",
    });
    expect(next.comments).toHaveLength(1);
    expect(next.comments[0]?.text).toBe("On my way.");
  });
});
