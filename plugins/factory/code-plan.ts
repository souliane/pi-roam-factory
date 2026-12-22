// What the code in files would change in a factory as it is now. Made anew after each change, so what is left is always
// what still differs. Pure.

import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { Code } from "./code.ts";
import type { Change } from "./code-change.ts";
import { difference, namesTwice } from "./code-difference.ts";

/** Whether this Pi offers a model. */
export type Offers = (model: ModelChoice) => boolean;

/** What would change, and what of the code can't be taken here. */
export type Plan = {
	readonly changes: readonly Change[];
	/** The changes to a model this Pi doesn't offer. */
	readonly noModel: readonly { readonly change: Change; readonly model: ModelChoice }[];
	/** The names two loops here have, so that it can't be told which one is meant. */
	readonly twice: readonly string[];
	/** The loops of one's own that aren't here: this version makes none (`addOwnLoop`). */
	readonly noNew: readonly string[];
};

/** What takes `now` to what `code` says. */
export function planOf(now: Code, code: Code, offers: Offers): Plan {
	const twice = namesTwice(now.ownLoops ?? []).filter((name) => code.ownLoops?.some((loop) => loop.name === name));
	const meant = { ...code, ownLoops: (code.ownLoops ?? []).filter(({ name }) => !twice.includes(name)) };
	const wanted = difference(now, meant);
	const all = wanted.filter(({ kind }) => kind !== "new-own").map((change) => ({ change, model: modelIn(change) }));
	const missing = all.flatMap(({ change, model }) => (model === null || offers(model) ? [] : [{ change, model }]));
	const without = new Set(missing.map(({ change }) => change));
	return {
		changes: all.flatMap(({ change }) => (without.has(change) ? [] : [change])),
		noModel: missing,
		twice,
		noNew: wanted.flatMap((change) => (change.kind === "new-own" ? [change.made.name] : [])),
	};
}

function modelIn(change: Change): ModelChoice | null {
	if (change.kind === "setting") return change.name === "model" ? change.to : null;
	return change.kind === "own" && change.field === "model" ? change.to : null;
}
