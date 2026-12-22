// Where the factory's pages send a person outside of them: the coding app, which has the chats, the sessions and the
// Inbox. Its pieces are named as data, since it exports none.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { Destination } from "@earendil-works/pi-roam/v1/web";
import { FactoryApp } from "./factories.ts";

/** A session or a place, in the coding app. */
export const IN_CODING: Destination = { kind: "app", app: CodingApp };

/** What a session changed, compared with the default branch, with room for comments its agent gets. */
export const ITS_CHANGE: Destination = { kind: "app", app: CodingApp, piece: ["~side", "pi.vcs.changes"] };

/** "How it works", in the factory's app. */
export const HOW: Destination = { kind: "app", app: FactoryApp, piece: ["how"] };

/** The score card, in the factory's app. */
export const SCORE: Destination = { kind: "app", app: FactoryApp, piece: ["score"] };

/** The Inbox. */
export const INBOX: Destination = { kind: "app", app: CodingApp, piece: ["~inbox"] };

/** A new chat in `workspace`. */
export function newChat(workspace: WorkspaceId): Destination {
	return { kind: "app", app: CodingApp, piece: ["~new", workspace] };
}
