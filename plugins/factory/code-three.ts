// Three states of each value of a factory: what its repository last said, what the repository says now, and what
// stands here. What is new there since the last time is asked about, and until the answer what stands here counts;
// what was changed only here stays, and can be proposed. Pure.

import { CODE_STEPS, type Code, type OwnLoopCode, SHIPPED_CODE } from "./code.ts";
import { type Change, keyOf } from "./code-change.ts";
import { difference, gone } from "./code-difference.ts";
import { ownName } from "./code-plan.ts";
import { LOOPS, type Repository } from "./contract.ts";

/** The values that differ between here and the repository; each change takes one to the repository's. */
export type Sorted = {
	/** New there since the last time: a person says which of them count. */
	readonly asked: readonly Change[];
	/** Changed only here, or refused before. */
	readonly kept: readonly Change[];
};

/** A new factory: as shipped, and nothing runs in it yet, nor is anything in its lists. */
const NEW: Code = {
	settings: { ...SHIPPED_CODE.settings, privateWords: [] },
	...(SHIPPED_CODE.steps === undefined ? {} : { steps: SHIPPED_CODE.steps }),
	loops: Object.fromEntries(LOOPS.map((loop) => [loop, { on: false, ...SHIPPED_CODE.loops[loop] }])),
	ownLoops: [],
	repositories: [],
};

/** What the repository last said, `null`: nothing yet; `owed`: the values (`keyOf`) it said that never got here. */
export type Before = { readonly said: Code | null; readonly owed: readonly string[] };

/** Sorts what differs between `here` and `there`. */
export function sorted({ said, owed }: Before, there: Code, here: Code): Sorted {
	const all = [...difference(here, there), ...gone(here, there)];
	if (said === null) return { asked: all, kept: [] };
	const base = whole(said);
	const news = [...difference(base, there), ...gone(base, there)];
	const isNew = (change: Change) => owed.includes(keyOf(change)) || news.some((other) => sameValue(change, other));
	return { asked: all.filter(isNew), kept: all.filter((change) => !isNew(change)) };
}

/** Names of repositories that nobody may read in the repository with the code: none where only its people read it. */
export function hiddenIn(isPublic: boolean, repositories: readonly Repository[]): readonly string[] {
	// `public` is `null` until it is known.
	return isPublic ? repositories.filter((each) => each.public !== true).map(({ repository }) => repository) : [];
}

/**
 * What to propose to the repository: the changes made only here, and the code with them. A repository in `hidden` isn't
 * put on its list.
 */
export function toPropose(
	before: Before,
	there: Code,
	here: Code,
	hidden: readonly string[] = [],
): { changes: readonly Change[]; code: Code; hidden: readonly string[] } {
	const { kept } = sorted(before, there, here);
	const all = [...difference(there, here), ...gone(there, here)].filter((change) =>
		kept.some((other) => sameValue(change, other)),
	);
	const isHidden = (change: Change) => change.kind === "new-repository" && hidden.includes(change.repository);
	const changes = all.filter((change) => !isHidden(change));
	return {
		changes,
		code: changes.reduce(changed, there),
		hidden: all.flatMap((change) =>
			change.kind === "new-repository" && isHidden(change) ? [change.repository] : [],
		),
	};
}

/** What the repository counts as having said once a person answered about `there`: what it leaves out, as before. */
export function heard(before: Code | null, there: Code): Code {
	return whole(there, whole(before));
}

/** `code` with everything it leaves out from `base`. */
function whole(code: Code | null, base: Code = NEW): Code {
	if (code === null) return base;
	return {
		settings: { ...base.settings, ...code.settings },
		steps: Object.fromEntries(CODE_STEPS.map((step) => [step, { ...base.steps?.[step], ...code.steps?.[step] }])),
		loops: Object.fromEntries(LOOPS.map((loop) => [loop, { ...base.loops[loop], ...code.loops[loop] }])),
		ownLoops: code.ownLoops ?? base.ownLoops ?? [],
		repositories: code.repositories ?? base.repositories ?? [],
	};
}

/** `code` after `change`. */
export function changed(code: Code, change: Change): Code {
	switch (change.kind) {
		case "setting":
			return { ...code, settings: { ...code.settings, [change.name]: change.to } };
		case "loop": {
			const { loop, field, to } = change;
			return { ...code, loops: { ...code.loops, [loop]: { ...code.loops[loop], [field]: to } } };
		}
		case "step": {
			const { step, field, to } = change;
			return { ...code, steps: { ...code.steps, [step]: { ...code.steps?.[step], [field]: to } } };
		}
		case "new-repository":
		case "gone-repository":
			return { ...code, repositories: changedRepositories(code.repositories ?? [], change) };
		default:
			return { ...code, ownLoops: changedOwnLoops(code.ownLoops ?? [], change) };
	}
}

function changedOwnLoops(
	loops: readonly OwnLoopCode[],
	change: Extract<Change, { readonly kind: "own" | "new-own" | "gone-own" }>,
): readonly OwnLoopCode[] {
	if (change.kind === "new-own") return [...loops, change.made];
	if (change.kind === "gone-own") return loops.filter(({ name }) => name !== change.name);
	return loops.map((loop) => (loop.name === change.name ? { ...loop, [change.field]: change.to } : loop));
}

function changedRepositories(
	names: readonly string[],
	{ kind, repository }: Extract<Change, { readonly kind: "new-repository" | "gone-repository" }>,
): readonly string[] {
	if (kind === "new-repository") return [...names, repository];
	return names.filter((name) => name.toLowerCase() !== repository.toLowerCase());
}

/** Whether two changes are about one value; that a loop is there at all is about each of its values. */
function sameValue(a: Change, b: Change): boolean {
	const [one, other] = [ownName(a), ownName(b)];
	if (one !== undefined && one === other && (a.kind !== "own" || b.kind !== "own")) return true;
	return keyOf(a) === keyOf(b);
}
