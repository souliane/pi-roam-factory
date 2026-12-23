// One piece of work with everything a decision about it may look at, and the questions the table in flow.ts asks.
// The name of a question is its text in the table.

import { itIsToBeChecked, reportedGroundwork } from "./groundwork.ts";
import { builtIn, type PullWords, verdictIn } from "./reports.ts";
import { type Item, isPass, type Loop, privateFindings, type Run, type Settings, type Verdict } from "./shapes.ts";
import { fingerprintOf, type Issue, isPull, needsWork, openThreads, type Pull, problemsOf } from "./things.ts";

export const MOST_ROUNDS = 3;
export const MOST_OUTSIDER_CARDS = 3;

export type Case = {
	readonly item: Item;
	/** `null`: it is no longer open. */
	readonly thing: Issue | Pull | null;
	readonly settings: Settings;
	readonly loopsOn: readonly Loop[];
	/** A ticket whose writer wants no check. */
	readonly isWantedAsItIs: boolean;
	/** The default branch is red, so nothing is merged into it. */
	readonly isHeldByMain: boolean;
	readonly freeAgents: number;
	/** How many more questions about outsiders may be open. */
	readonly freeCards: number;
	/** How the session of this item ended, when it did. */
	readonly run: Run | null;
	/** The pull request that solves an issue or a ticket. */
	readonly ownPull: "open" | "merged" | "closed" | "none";
	/** Its branch is on GitHub. Only looked at when a coding session ended. */
	readonly isPushed: boolean;
};

export type Question = (about: Case) => boolean;

export function pullOf({ item, thing }: Case): Pull {
	if (thing === null || !isPull(thing)) throw new TypeError(`${item.key} was not read as a pull request`);
	return thing;
}

export function issueOf({ item, thing }: Case): Issue {
	if (thing === null || isPull(thing)) throw new TypeError(`${item.key} was not read as an issue`);
	return thing;
}

/** Only what a finished review of exactly this head reported. */
export function verdictOf(about: Case): Verdict | null {
	const { run, item, thing } = about;
	if (run?.task !== "review" || thing === null) return null;
	const read = verdictIn(run, item, !thing.trusted);
	return read.fault === undefined ? read.value : null;
}

export function nothingToDo({ run }: Case): string | null {
	const built = run === null ? null : builtIn(run);
	return built?.kind === "nothing to do" ? built.reason : null;
}

/** The title and the text of a pull request that is still to be opened. */
export function pullTextOf({ run }: Case): PullWords | null {
	const built = run === null ? null : builtIn(run);
	return built?.kind === "pull request" ? built : null;
}

/** Why the report of the session could not be used; empty: nothing was wrong with it, or there was none. */
export function faultOfReport(about: Case): string {
	const { run, item, thing } = about;
	if (run === null || thing === null) return "";
	if (pullTextOf(about) !== null && !about.isPushed) return "It pushed no branch.";
	if (run.task === "review") return verdictIn(run, item, !thing.trusted).fault ?? "";
	return (run.task === "check" ? reportedGroundwork(about).fault : run.unreadable) ?? "";
}

/** Why the pull request can't be merged now, in plain words. */
export function hindrancesOf(about: Case): readonly string[] {
	const pull = pullOf(about);
	const reasons: readonly (readonly [string, boolean])[] = [
		["the factory leaves it alone", pull.leftAlone !== null],
		["it is a draft", pull.draft],
		[`the checks of ${pull.base} fail`, about.isHeldByMain],
		["its checks fail", pull.checks === "red"],
		["its checks still run", pull.checks === "running"],
		[`it conflicts with ${pull.base}`, pull.mergeState === "conflict"],
		[`it is behind ${pull.base}`, pull.mergeState === "behind"],
		["comments on it are still open", openThreads(pull).length > 0],
		["somebody asked for changes", pull.changesRequested || pull.remarks.length > 0],
		["the repository demands an approval by somebody else", pull.needsApproval],
		["a rule of the repository holds it back", pull.mergeState === "blocked" && !pull.needsApproval],
	];
	return reasons.filter(([, holds]) => holds).map(([reason]) => reason);
}

export function always(): boolean {
	return true;
}

/** Not to exactly this text and commit. */
export function anOutsiderWroteItAndNobodySaidYes({ item, thing }: Case): boolean {
	return thing !== null && !thing.trusted && item.shown !== fingerprintOf(thing);
}

/** The card shows another text or commit than there is now. */
export function whatWasShownChanged(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about);
}

export function anOutsiderWroteItAndFewAreAskedAbout(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about) && about.freeCards > 0;
}

function anAgentMayStart(about: Case): boolean {
	return about.freeAgents > 0 && !anOutsiderWroteItAndNobodySaidYes(about);
}

export function itIsToBeCheckedAndAnAgentMayStart(about: Case): boolean {
	return itIsToBeChecked(about) && anAgentMayStart(about);
}

export function itNeedsNoCheckAndAnAgentMayStart(about: Case): boolean {
	return !itIsToBeChecked(about) && anAgentMayStart(about);
}

/** Green, or there are none: a review of anything else would soon be worth nothing. */
function itsChecksAreFine(about: Case): boolean {
	return ["green", "none"].includes(pullOf(about).checks);
}

export function anOutsiderWroteItAndItsChecksAreFine(about: Case): boolean {
	return anOutsiderWroteItAndFewAreAskedAbout(about) && itsChecksAreFine(about);
}

export function itsChecksAreFineAndAnAgentMayStart(about: Case): boolean {
	return itsChecksAreFine(about) && anAgentMayStart(about);
}

export function itIsTheRepairOfMainAndNobodyWasAsked({ item }: Case): boolean {
	return item.kind === "main" && item.shown === null;
}

export function aPersonStoppedIt({ run }: Case): boolean {
	return run?.ended === "stopped";
}

export function triesAreLeft({ item, settings }: Case): boolean {
	return item.tries + 1 < settings.tries;
}

export function itIsAnIssueAgain({ item }: Case): boolean {
	return item.kind === "issue";
}

export function itWasReopenedAfterTheMerge(about: Case): boolean {
	const { item, thing } = about;
	if (item.kind !== "issue" || thing === null) return false;
	const { reopenedAt } = issueOf(about);
	return reopenedAt !== null && Date.parse(reopenedAt) > Date.parse(item.since);
}

export function itsPullIsOpen({ ownPull }: Case): boolean {
	return ownPull === "open";
}

export function itsPullWasMerged({ ownPull }: Case): boolean {
	return ownPull === "merged";
}

export function itsPullIsGone({ ownPull }: Case): boolean {
	return ownPull === "closed" || ownPull === "none";
}

export function aPullRequestWasHandedIn(about: Case): boolean {
	return about.isPushed && pullTextOf(about) !== null;
}

export function aTicketNeedsNothing(about: Case): boolean {
	return about.item.kind === "ticket" && nothingToDo(about) !== null;
}

export function anIssueNeedsNothing(about: Case): boolean {
	return about.item.kind !== "ticket" && nothingToDo(about) !== null;
}

export function theHeadMoved(about: Case): boolean {
	return about.item.head !== pullOf(about).head;
}

export function someoneTrustedMovedTheHead(about: Case): boolean {
	return theHeadMoved(about) && pullOf(about).trusted;
}

export function theReviewPassed(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && isPass(verdict);
}

export function theReviewFoundSomething(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && !isPass(verdict);
}

export function itIsOursAndBroken(about: Case): boolean {
	const pull = pullOf(about);
	return pull.ours && problemsOf(pull).length > 0;
}

export function itIsOursAndNeedsWork(about: Case): boolean {
	return pullOf(about).ours && !everythingIsRepairedOrAnswered(about);
}

export function everythingIsRepairedOrAnswered(about: Case): boolean {
	return !needsWork(pullOf(about)) && !aWeaknessIsKnown(about) && !itsSetupStillFails(about);
}

/** Until it works in the folder of a repair: once it may have failed by chance, such as a download that broke off. */
function itsSetupStillFails({ item, run }: Case): boolean {
	return item.setupFails !== null && run?.setupWorks !== true;
}

/**
 * Nothing else is known against it, and nobody repaired it yet: an earlier session may have left a repair in its folder
 * that it never pushed, and the setup works there for that.
 */
export function onlyItsSetupIsToRepair(about: Case): boolean {
	const { setupFails, tries } = about.item;
	return setupFails !== null && tries === 0 && !needsWork(pullOf(about)) && !aWeaknessIsKnown(about);
}

/** So nobody could run its tests: it is repaired before anybody reviews it. */
export function onlyItsOwnSetupFails({ run }: Case): boolean {
	return run?.setupFails !== undefined;
}

/** A review told it to the owner only. It holds until another review finds it gone. */
export function aWeaknessIsKnown({ item }: Case): boolean {
	return item.secret !== null;
}

export function theReviewFoundAWeakness(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && privateFindings(verdict).some(({ blocking }) => blocking);
}

/** It passed, but there is no merge card of ours that could tell the owner what the review said to them only. */
export function theReviewTellsOfOthersWork(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && isPass(verdict) && privateFindings(verdict).length > 0 && !pullOf(about).ours;
}

export function itPassedAndTheOwnerKnows(about: Case): boolean {
	return about.item.told !== null && !aWeaknessIsKnown(about) && !pullOf(about).ours;
}

/** And GitHub has worked out that there is no conflict. */
export function nothingIsLeftToRepair(about: Case): boolean {
	return everythingIsRepairedOrAnswered(about) && pullOf(about).mergeState !== "unknown";
}

export function itIsOursAndHadAllItsRounds(about: Case): boolean {
	return pullOf(about).ours && about.item.rounds >= MOST_ROUNDS;
}

/** Its repair brought no new commit, only answers, and the review after it wants the same again. */
export function itIsOursAndWasSentBackAtTheSameCommit(about: Case): boolean {
	const { head, repairedHead, tries } = about.item;
	return pullOf(about).ours && repairedHead !== null && repairedHead === head && tries === 0;
}

export function itIsOursAndAnAgentMayStart(about: Case): boolean {
	return pullOf(about).ours && anAgentMayStart(about);
}

export function itMayBeMerged(about: Case): boolean {
	const pull = pullOf(about);
	const wasReviewed = about.item.head === pull.head;
	return pull.ours && wasReviewed && pull.mergeState === "clean" && hindrancesOf(about).length === 0;
}

/** What is merged there tells every later agent what to do, so a person says yes to each change of it. */
function itSteersTheAgents({ item, settings: { settingsIn } }: Case): boolean {
	return settingsIn !== null && item.key.toLowerCase().startsWith(`${settingsIn.toLowerCase()}#`);
}

export function itMayBeMergedWithoutAsking(about: Case): boolean {
	const isPlain = pullOf(about).checks === "green" && about.item.weakened.length === 0 && about.item.told === null;
	return itMayBeMerged(about) && about.settings.merge === "by-itself" && isPlain && !itSteersTheAgents(about);
}

export function itMayNotBeMerged(about: Case): boolean {
	const pull = pullOf(about);
	return !pull.ours || hindrancesOf(about).length > 0;
}
