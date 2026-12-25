import type { NodeSavedSession, NodeSavedState } from "@atproto/oauth-client-node";

export type SavedOAuthSession = {
  did: string;
  handle: string;
  oauth: NodeSavedSession;
};

export type SavedOAuthStateMap = Record<string, NodeSavedState>;

export type SignedInProfile = {
  did: string;
  handle: string;
};
