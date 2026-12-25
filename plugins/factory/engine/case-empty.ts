// A pull request that changes nothing any more: its repair took all of it back, or the branch it goes to has all of it by now.
// A merge would only say what isn't so, and no agent can do anything about it.

import type { Case } from "./case.ts";
import { isPull } from "./things.ts";

export function itIsOursAndChangesNothing({ item, thing }: Case): boolean {
	if (thing === null || !isPull(thing) || item.unsent !== null) return false;
	// Whoever sent it back with words wants something to be in it.
	const isWanted = item.sentBack === "waiting" || item.sentBack === "given";
	return thing.ours && thing.isEmpty && !isWanted;
}

/** Its card was answered with words: they are what is to be in it. */
export function itIsWantedAllTheSame({ item, thing }: Case): boolean {
	return item.unsent === null && thing !== null && isPull(thing) && thing.ours && thing.isEmpty;
}
