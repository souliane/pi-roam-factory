// The step before building: a short session looks whether a wish still holds, and gathers what the builder should know.

import type { Case } from "./case.ts";
import type { Event } from "./flow.ts";
import { groundworkIn, type Reported } from "./reports.ts";
import { DONE, type Groundwork, type Item, type Start, type State } from "./shapes.ts";
import { fingerprintOf } from "./things.ts";

export const AS_PROPOSED = "Do it as proposed";
export const AS_WRITTEN = "Do it as written";
export const LEAVE_IT = "Leave it";

/** What was found out and decided about the text as it is now. About an earlier one it says nothing. */
function groundworkOf({ item, thing }: Pick<Case, "item" | "thing">): Groundwork | null {
	return thing !== null && item.checked === fingerprintOf(thing) ? item.groundwork : null;
}

/** The check had nothing against it, or a person decided. */
function isSettled(about: Case): boolean {
	const groundwork = groundworkOf(about);
	return groundwork !== null && (groundwork.verdict === "go" || groundwork.decision !== null);
}

/** The repair of the default branch is asked about anyway. */
export function itIsToBeChecked(about: Case): boolean {
	const isAWish = about.item.kind === "issue" || about.item.kind === "ticket";
	return about.settings.check && isAWish && !about.isWantedAsItIs && !isSettled(about);
}

export function itsTextChanged({ item, thing }: Case): boolean {
	return thing !== null && item.checked !== fingerprintOf(thing);
}

/** Only what a finished check of this very text reported. */
export function reportedGroundwork(about: Case): Reported<Groundwork> {
	const { run } = about;
	if (run?.task !== "check") return { fault: "" };
	return itsTextChanged(about) ? { fault: "The text changed meanwhile." } : groundworkIn(run);
}

export function theCheckSaysGo(about: Case): boolean {
	const read = reportedGroundwork(about);
	return read.fault === undefined && read.value.verdict === "go";
}

export function theCheckDoubts(about: Case): boolean {
	const read = reportedGroundwork(about);
	return read.fault === undefined && read.value.verdict !== "go";
}

/** What a person decided by an answer; `null`: this was none. `words`: their own, when they are none of the choices. */
export function decisionBy(event: Event, words: string): string | null {
	if (event === "a person says yes") return AS_PROPOSED;
	return event === "a person wants it as written" ? words || AS_WRITTEN : null;
}

export function groundworkAfter(to: State, about: Case, decision: string | null): Pick<Item, "checked" | "groundwork"> {
	const { item, thing } = about;
	const { checked, groundwork } = item;
	if (DONE.includes(to)) return { checked, groundwork: null };
	if (to === "checking" && thing !== null) return { checked: fingerprintOf(thing), groundwork: null };

	const read = item.state === "checking" ? reportedGroundwork(about) : null;
	if (read !== null && read.fault === undefined) return { checked, groundwork: read.value };
	if (item.state !== "asked-to-build" || groundwork === null || decision === null) return { checked, groundwork };
	return { checked, groundwork: { ...groundwork, decision } };
}

/** What a person decided about the wish: it wins over the text of the issue or the ticket, as long as that is the same. */
export function decisionAbout(about: Pick<Case, "item" | "thing">): string | null {
	const groundwork = groundworkOf(about);
	if (groundwork === null || groundwork.decision === null) return null;
	const { decision, instead } = groundwork;
	return decision === AS_PROPOSED && instead !== null ? `${AS_PROPOSED}: ${instead}` : decision;
}

/** For the builder. */
export function factsOfGroundwork(about: Case): Start["facts"] {
	const groundwork = groundworkOf(about);
	if (groundwork === null) return {};
	const { why, context, couldNotRead } = groundwork;
	return {
		...factsOfDecision(decisionAbout(about)),
		groundwork: { why, context, could_not_read: couldNotRead },
	};
}

export function factsOfDecision(decision: string | null): Start["facts"] {
	return decision === null ? {} : { decision };
}

/** What of it is not for the public: what a person said in their own words, and what repeats a private ticket. */
export function privatePassages(items: readonly Item[]): readonly string[] {
	return items.flatMap(({ kind, groundwork }) => {
		if (groundwork === null) return [];
		const { decision, why, instead } = groundwork;
		const own = decision === null || decision === AS_PROPOSED || decision === AS_WRITTEN ? [] : [decision];
		return kind === "ticket" ? [...own, why, ...(instead === null ? [] : [instead])] : own;
	});
}
