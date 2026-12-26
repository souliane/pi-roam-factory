// Why a pull request can't be merged now, and who can settle that. The merge goes by it, and so does the line of finished work:
// what only a person can settle holds up nobody else.

import { needsWork, openThreads, type Pull, strangersThreads } from "./things.ts";

/**
 * `isAPersons`: nothing the factory or GitHub does settles it. `fromTheStart`: no agent works on it before that either;
 * without it an agent's work still comes first, such as the answer to a comment.
 */
export type Hindrance = {
	readonly reason: string;
	readonly isAPersons: boolean;
	readonly fromTheStart: boolean;
};

/** What its checks keep a merge waiting for; `null`: nothing. */
export function whatItsChecksHold({ checks }: Pick<Pull, "checks">): string | null {
	if (checks === "running") return "its checks still run";
	return checks === "red" ? "its checks fail" : null;
}

/** In plain words. `isHeldByMain`: the default branch is red, so nothing is merged into it. */
export function whatHolds(pull: Pull, isHeldByMain: boolean): readonly Hindrance[] {
	const checks = whatItsChecksHold(pull);
	const person = (reason: string, holds: boolean) => ({ reason, holds, isAPersons: true, fromTheStart: false });
	const start = (reason: string, holds: boolean) => ({ reason, holds, isAPersons: true, fromTheStart: true });
	const goesBy = (reason: string, holds: boolean) => ({ reason, holds, isAPersons: false, fromTheStart: false });
	const all = [
		start("the factory leaves it alone", pull.leftAlone !== null),
		start("it is a draft", pull.draft),
		person("it changes nothing any more", pull.isEmpty),
		goesBy(`the checks of ${pull.base} fail`, isHeldByMain),
		goesBy(checks ?? "", checks !== null),
		goesBy(`it conflicts with ${pull.base}`, pull.mergeState === "conflict"),
		goesBy(`it is behind ${pull.base}`, pull.mergeState === "behind"),
		person("comments on it are still open", openThreads(pull).length > strangersThreads(pull).length),
		person("somebody asked for changes", pull.changesRequested || pull.remarks.length > 0),
		start("the repository demands an approval by somebody else", pull.needsApproval),
		// GitHub says the same while a check that it demands runs, or hasn't begun yet.
		{ ...person("a rule of the repository holds it back", isHeldByARule(pull)), isAPersons: pull.checks === "green" },
	];
	return all.filter(({ holds }) => holds).map(({ holds: _, ...each }) => each);
}

function isHeldByARule({ mergeState, needsApproval }: Pull): boolean {
	return mergeState === "blocked" && !needsApproval;
}

/** Whether nothing goes on with it before a person did something. `isReady`: it is through its review. */
export function onlyAPersonHelpsIt(pull: Pull, isReady: boolean): boolean {
	const theirs = whatHolds(pull, false).filter(({ isAPersons }) => isAPersons);
	if (theirs.some(({ fromTheStart }) => fromTheStart)) return true;
	return isReady && theirs.length > 0 && !needsWork(pull);
}
