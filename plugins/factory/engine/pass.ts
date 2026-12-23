// What the report of a review must hold before it counts. The one place for it: the server refuses a report by it while the
// agent can still do what is missing, and the engine reads by it what was handed in.

import type { HandedIn } from "./reports.ts";

/** What is missing, and which things it is about. */
export type Lack = {
	readonly what:
		| "a finding that blocks"
		| "the verdict changes"
		| "a finding only a person can settle"
		| "what was asked for"
		| "something asked for"
		| "a reason for a weaker check"
		| "what a test holds"
		| "a look at the pages"
		| "a proof"
		| "the end of the change"
		| "what can't be shown";
	readonly about: readonly string[];
};

/** How much of an outsider's change its reviewer was shown. `files`: those of it that are no text. */
export type Shown = { readonly isWhole: boolean; readonly files: readonly string[] };

/** What the change is like. `weakened`: the ids of what it makes weaker about its own checks. */
export type Judged = {
	readonly nothingWasRun: boolean;
	/** People see something of it. */
	readonly isVisible: boolean;
	readonly weakened: readonly number[];
	/** `null`: the reviewer read it by itself, or it isn't known here. */
	readonly shown: Shown | null;
};

/** `null`: nothing. */
export function lackOf(report: HandedIn["review"], change: Judged): Lack | null {
	const blocks = report.findings.some(({ blocking }) => blocking);
	// The description, a label, a setting: no commit repairs it, so it would hold the work up for ever.
	const unsettled = report.findings.filter((each) => each.for_person === true && each.blocking);
	if (unsettled.length > 0)
		return lack(
			"a finding only a person can settle",
			unsettled.map(({ text }) => text),
		);
	if (report.verdict === "changes") return blocks ? null : lack("a finding that blocks");
	if (blocks) return lack("the verdict changes");
	const lacks = lackOfSight(change) ?? lackOfWishes(report) ?? lackOfReasons(report, change);
	return lacks ?? (change.nothingWasRun ? null : (lackOfProof(report) ?? lackOfLooks(report, change)));
}

function lack(what: Lack["what"], about: Lack["about"] = []): Lack {
	return { what, about };
}

/** Nobody passes what nobody saw. */
function lackOfSight({ shown }: Judged): Lack | null {
	if (shown === null) return null;
	if (!shown.isWhole) return lack("the end of the change");
	return shown.files.length === 0 ? null : lack("what can't be shown", shown.files);
}

function lackOfWishes({ asked }: HandedIn["review"]): Lack | null {
	if (asked.length === 0) return lack("what was asked for");
	const open = asked.filter(({ done }) => !done).map(({ what }) => what);
	return open.length === 0 ? null : lack("something asked for", open);
}

function lackOfReasons({ weakened: given = [] }: HandedIn["review"], { weakened }: Judged): Lack | null {
	const reasons = new Set(given.filter(({ reason }) => reason.trim() !== "").map(({ id }) => id));
	const bare = weakened.filter((id) => !reasons.has(id)).map(String);
	return bare.length === 0 ? null : lack("a reason for a weaker check", bare);
}

function lackOfProof({ proof = [], no_proof: noProof }: HandedIn["review"]): Lack | null {
	const unmarked = proof.filter((each) => !(each.fails_without || each.guards)).map(({ test }) => test);
	if (unmarked.length > 0) return lack("what a test holds", unmarked);
	return proof.some((each) => each.fails_without) || noProof ? null : lack("a proof");
}

function lackOfLooks({ seen = [], not_seen: notSeen }: HandedIn["review"], { isVisible }: Judged): Lack | null {
	return !isVisible || seen.length > 0 || notSeen ? null : lack("a look at the pages");
}
