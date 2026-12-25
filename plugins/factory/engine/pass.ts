// What the report of a review must hold before it counts. The one place for it: the server refuses a report by it while the
// agent can still do what is missing, and the engine reads by it what was handed in.

import type { HandedIn } from "./reports.ts";

/** What is missing, and which things it is about. */
export type Lack = {
	readonly what:
		| "a finding that blocks"
		| "the verdict changes"
		| "a finding only a person can settle"
		| "what it tells the world"
		| "what was asked for"
		| "something asked for"
		| "a reason for a weaker check"
		| "whether less is checked"
		| "what a test holds"
		| "a look at the pages"
		| "a check of the pages"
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
	/** Its reviewer has the script that looks for faults in a page (`in-page.ts`); `false` also where that isn't known. */
	readonly hasPageScript: boolean;
	/** `null`: the reviewer read it by itself, or it isn't known here. */
	readonly shown: Shown | null;
	/** Nothing of it is public yet: what it would tell the world has to be said first. */
	readonly isReadFirst: boolean;
};

/** `null`: nothing. */
export function lackOf(report: HandedIn["review"], change: Judged): Lack | null {
	const lacks = lackOfVerdict(report);
	if (lacks !== null || report.verdict === "changes") return lacks;
	if (change.isReadFirst && report.tells === undefined) return lack("what it tells the world");
	const more = lackOfSight(change) ?? lackOfWishes(report) ?? lackOfReasons(report, change);
	return more ?? (change.nothingWasRun ? null : (lackOfProof(report) ?? lackOfLooks(report, change)));
}

/** Whether its verdict fits what it found. */
function lackOfVerdict({
	verdict,
	findings,
	tells,
}: HandedIn["second"] & Pick<HandedIn["review"], "tells">): Lack | null {
	const blocks =
		findings.some(({ blocking }) => blocking) || Object.values(tells ?? {}).some(({ length }) => length > 0);
	// The description, a label, a setting: no commit repairs it, so it would hold the work up for ever.
	const unsettled = findings.filter((each) => each.for_person === true && each.blocking);
	if (unsettled.length > 0)
		return lack(
			"a finding only a person can settle",
			unsettled.map(({ text }) => text),
		);
	if (verdict === "changes") return blocks ? null : lack("a finding that blocks");
	return blocks ? lack("the verdict changes") : null;
}

/** The whole of what a second look has to say. `weakened`: the ids of what it has to settle. */
export function lackOfSecond(report: HandedIn["second"], weakened: readonly number[]): Lack | null {
	const said = new Set((report.checks ?? []).filter(({ why }) => why.trim() !== "").map(({ id }) => id));
	const bare = weakened.filter((id) => !said.has(id)).map(String);
	return lackOfVerdict(report) ?? (bare.length === 0 ? null : lack("whether less is checked", bare));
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

function lackOfLooks(report: HandedIn["review"], { isVisible, hasPageScript }: Judged): Lack | null {
	const { seen = [], not_seen: notSeen, not_checked: notChecked } = report;
	if (isVisible && seen.length === 0 && !notSeen) return lack("a look at the pages");
	const unchecked = seen.filter(({ checked }) => checked === undefined).map(({ page }) => page);
	return !hasPageScript || unchecked.length === 0 || notChecked ? null : lack("a check of the pages", unchecked);
}
