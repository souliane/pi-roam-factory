// What the code in files would change in a factory as it is now. Made anew after each change, so what is left is always
// what still differs. Pure.

import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { Code } from "./code.ts";
import { type Change, keyOf } from "./code-change.ts";
import { difference, namesTwice } from "./code-difference.ts";

/** Whether this Pi offers a model. */
export type Offers = (model: Wished) => boolean;

/** A model by its provider. */
export type Wished = Pick<ModelChoice, "provider" | "model">;

/** What would change, and what of the code can't be taken here. */
export type Plan = {
	readonly changes: readonly Change[];
	/** The changes to a model this Pi doesn't offer. */
	readonly noModel: readonly { readonly change: Change; readonly model: Wished }[];
	/** The names two loops here have, so that it can't be told which one is meant. */
	readonly twice: readonly string[];
};

/** What takes `now` to what `code` says. */
export function planOf(now: Code, code: Code, offers: Offers): Plan {
	return planFor(now, difference(now, code), offers);
}

/** What of `wanted` can be made in `now`. */
export function planFor(now: Code, wanted: readonly Change[], offers: Offers): Plan {
	const twice = namesTwice(now.ownLoops ?? []).filter((name) => wanted.some((change) => ownName(change) === name));
	const all = wanted
		.filter((change) => !twice.includes(ownName(change) ?? ""))
		.map((change) => ({ change, model: modelIn(change) }));
	const missing = all.flatMap(({ change, model }) => (model === null || offers(model) ? [] : [{ change, model }]));
	const without = new Set(missing.map(({ change }) => change));
	return {
		changes: all.flatMap(({ change }) => (without.has(change) ? withoutModel(change) : [change])),
		noModel: missing,
		twice,
	};
}

/** The loop of one's own that `change` is about. */
export function ownName(change: Change): string | undefined {
	if (change.kind === "new-own") return change.made.name;
	return change.kind === "own" || change.kind === "gone-own" ? change.name : undefined;
}

/** The value (`keyOf`) that stays open where `change` can't bring its model. */
export function modelKey(change: Change): string {
	return change.kind === "new-own" ? `ownLoops.${change.made.name}.model` : keyOf(change);
}

export function modelIn(change: Change): Wished | null {
	if (change.kind === "new-own") return change.made.model ?? null;
	if (change.kind === "setting" && change.name === "model") return change.to;
	const isModel = (change.kind === "step" || change.kind === "own") && change.field === "model";
	return isModel ? change.to : null;
}

/** Whether `change` switches on a loop that has no model of its own: then Pi has to have one for new sessions. */
export function needsModel(change: Change, here: Code): boolean {
	if (change.kind === "new-own") return change.made.on === true && (change.made.model ?? null) === null;
	if (change.kind === "own" && change.field === "on" && change.to)
		return (here.ownLoops?.find(({ name }) => name === change.name)?.model ?? null) === null;
	if (change.kind !== "loop" || change.field !== "on" || !change.to) return false;
	return (here.steps?.[change.loop]?.model ?? here.settings.model ?? null) === null;
}

/** What is left of `change` where its model isn't offered: a new loop thinks with what a new session starts with. */
function withoutModel(change: Change): Change[] {
	if (change.kind !== "new-own") return [];
	const { model: _missing, ...made } = change.made;
	return [{ kind: "new-own", made }];
}
