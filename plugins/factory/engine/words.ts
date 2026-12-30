// The sentences on the Board: what a piece of work waits for, and why it is stuck.

import {
	anOutsiderWroteItAndNobodySaidYes,
	anotherCardWaits,
	anUpdateIsToBeAllowed,
	blockersOf,
	type Case,
	faultOfReport,
	hindrancesOf,
	isBeingBroughtUp,
	itsChecksAllowAReview,
	itWaitsForGitHubsWord,
	itWaitsForItsTarget,
	nothingToDo,
	pullOf,
	theReviewFoundAWeakness,
	theReviewTellsOfOthersWork,
	verdictOf,
} from "./case.ts";
import { itIsOursAndChangesNothing } from "./case-empty.ts";
import {
	hadAllItsConflicts,
	hadAllItsRepairs,
	MOST_CONFLICT_REPAIRS,
	MOST_REPAIRS,
	MOST_ROUNDS,
	onlyItsChecksTurnedRedMeanwhile,
	onlyTheLastTryIsLeft,
	roundsSoFar,
	wasTriedOftenEnough,
} from "./case-repairs.ts";
import { whatItsChecksHold } from "./hindrances.ts";
import { isAnswer, isReview } from "./marks.ts";
import type { Item, Loop, State } from "./shapes.ts";
import { isPull, type Pull, strangersThreads, type Thread, trustedComments } from "./things.ts";

const PLAIN_NOTES: Partial<Record<State, string>> = {
	building: "An agent builds it.",
	reviewing: "An agent reviews it.",
	fixing: "An agent repairs it.",
	merging: "It is being merged.",
	merged: "Merged.",
	declined: "A person said no.",
};

/** `#12`, or a ticket's title. */
export function nameOf({ number, title }: Case["item"]): string {
	return number === null ? `“${title}”` : `#${number}`;
}

const WAITS_FOR_A_LOOP: readonly State[] = ["found", "built", "findings", "ready"];

function whatIsLookedAtTwice({ sensitive }: Item): string {
	return sensitive.length > 0
		? "It passed. A second agent looks for mistakes with security and money alone."
		: "It passed. A second agent looks whether less is checked after it.";
}

/** Why it waits for no loop, whatever else is to be done: on hold, or a draft. `null`: neither. */
function whatStopsIt({ isOnHold, thing, waitingBehind: count }: Case): string | null {
	if (isOnHold) return "On hold, until somebody lets it go on.";
	if (thing === null || !isPull(thing) || !thing.draft) return null;
	if (count === 0) return "A draft, so nothing goes on with it until it is marked ready for review on GitHub.";
	const [waiting, goes] = count === 1 ? ["piece waits", "it goes"] : ["pieces wait", "they go"];
	return `A draft, so nothing goes on with it. ${count} finished ${waiting} behind it. Mark it ready for review on GitHub, or put it on hold here and ${goes} on without it.`;
}

/** One sentence for the board. */
export function noteOf(about: Case): string {
	const { state } = about.item;
	const stopped = WAITS_FOR_A_LOOP.includes(state) ? whatStopsIt(about) : null;
	if (stopped !== null) return stopped;
	switch (state) {
		case "asked":
			return whatIsAsked(about);
		case "found":
			return whatFoundWaitsFor(about);
		case "second-look":
			return whatIsLookedAtTwice(about.item);
		case "built":
			return `Handed in. It is read here before anything of it goes to GitHub. ${whatItWaitsFor("review", about)}`;
		case "proposed":
			return about.item.unsent === null
				? "Its pull request is open."
				: "It passed its review here, and is sent to GitHub now.";
		case "ready":
			return whatPassedWaitsFor(about);
		case "asked-to-merge":
			return `Reviewed and ready: may it be merged?${strangersComments(pullOf(about))}`;
		case "findings":
			return whatFindingsWaitFor(about);
		case "closed": {
			const reason = nothingToDo(about);
			if (about.item.kind === "main") return "It is green again.";
			return reason === null ? "Closed, or no longer handed to the factory." : `Nothing to do here: ${reason}`;
		}
		default:
			return PLAIN_NOTES[state] ?? about.item.note;
	}
}

function whatPassedWaitsFor(about: Case): string {
	if (about.item.unsent === null) return `${whatReadyWaitsFor(about)}${strangersComments(pullOf(about))}`;
	const { goesBefore } = about;
	return goesBefore === null
		? `It passed its review here. ${waitsFor("ship", about)}`
		: `It passed its review here. One pull request is open at a time: ${nameOf(goesBefore)} goes before it.`;
}

const MOST_NAMES = 3;

/** Whose comments on lines of it are open, though a merge doesn't wait for them; empty: nobody's. */
export function strangersComments(pull: Pull): string {
	const authors = strangersThreads(pull).map(({ comments }) => `@${comments[0]?.author ?? "ghost"}`);
	if (authors.length === 0) return "";
	const names = [...new Set(authors)];
	const more = names.length > MOST_NAMES ? ` and ${names.length - MOST_NAMES} more` : "";
	const what = authors.length === 1 ? "a comment" : `${authors.length} comments`;
	const who = names.length === 1 ? "somebody" : "people";
	return ` Still open: ${what} by ${who} without write access, ${names.slice(0, MOST_NAMES).join(", ")}${more}.`;
}

/** `about` is how things stood when it happened; `refusal`: what GitHub or git said. */
export function whyStuck(about: Case, refusal: string): string {
	if (refusal !== "") return refusal;
	if (itIsOursAndChangesNothing(about)) return "It changes nothing any more. A card asks whether to close it.";
	const nothing = nothingToDo(about);
	if (nothing !== null) return `The agent found nothing to do: ${nothing}`;
	if (about.run?.ended === "stopped") return "A person stopped its session.";
	if (theReviewFoundAWeakness(about) || theReviewTellsOfOthersWork(about))
		return "Its review found something that isn't for the public. The card says what.";

	const { state } = about.item;
	if (state === "findings") return whatRepairsDidNotSolve(about);
	if (state === "proposed")
		return about.ownPull === "closed"
			? "Its pull request was closed without a merge."
			: "Its pull request is no longer there.";
	return whatTheSessionsBrought(about);
}

export function timesOf({ secondTries }: Item): string {
	return secondTries > 2 ? "three times" : "twice";
}

/** With when it is tried again: nobody has to do anything about it. */
export function whatAsideWaitsFor(item: Item, isAskedAbout: boolean): string {
	const { whyAside, secondTries, lacksRepair } = item;
	if (isAskedAbout) return `${whyAside ?? ""} A card asks about it.`;
	if (wasTriedOftenEnough(item))
		return `${whyAside ?? ""} It was tried again ${timesOf(item)}, so a card asks about it.`;
	if (onlyTheLastTryIsLeft(item)) return `${whyAside ?? ""} A fresh agent looks for another way now.`;
	const when =
		secondTries === 0
			? "Tried again by itself once the default branch moves on, or after six hours."
			: "Tried once more by itself after six hours.";
	const sooner = lacksRepair ? " It goes on at once when nothing is left to repair and its checks are green." : "";
	return `${whyAside ?? ""} ${when}${sooner}`;
}

const CHECKS_TURNED_RED =
	"Its repair left the commit as it was. All that was found is answered, but its checks turned red while it worked.";

/** A finding of a review that no answer has met: a repair that left the commit as it was had answered all before. */
function aReviewFoundMore({ threads, remarks }: Pull): boolean {
	const isNew = (thread: Thread) =>
		thread.byFactory && !thread.resolved && !trustedComments(thread).some(({ text }) => isAnswer(text));
	return threads.some(isNew) || remarks.some(({ text, answered }) => !answered && isReview(text));
}

function whatRepairsDidNotSolve(about: Case): string {
	const hindrances = hindrancesOf(about);
	const why = hindrances.length === 0 ? "" : `: ${hindrances.join(", ")}`;
	const again = aReviewFoundMore(pullOf(about)) ? ", and the review wants the same again" : "";
	if (!hadAllItsRepairs(about) && about.item.setupFails !== null)
		return "Its setup failed once more before its review, and its repair changed nothing. It works on the branch it goes to.";
	if (hadAllItsConflicts(about))
		return `It clashed again and again with what others merged or what goes before it, after ${MOST_CONFLICT_REPAIRS} repairs of nothing else.`;
	if (!hadAllItsRepairs(about)) return `Its repair left the commit as it was${again}${why}.`;
	const all =
		roundsSoFar(about) >= MOST_ROUNDS ? `${MOST_ROUNDS} rounds of repairs` : `${MOST_REPAIRS} repairs in all`;
	return `After ${all} it still isn't ready${why}.`;
}

const BROUGHT_NOTHING: Partial<Record<State, string>> = {
	building: "ended without a pull request",
	built: "ended without a commit",
	reviewing: "ended without a verdict",
	"second-look": "ended without a verdict",
};

function whatTheSessionsBrought(about: Case): string {
	const { state, tries } = about.item;
	if (state === "fixing" && onlyItsChecksTurnedRedMeanwhile(about)) return CHECKS_TURNED_RED;
	const sessions = tries === 0 ? "One session" : `${tries + 1} sessions`;
	return `${sessions} ${BROUGHT_NOTHING[state] ?? "ended and left it as it was"}. ${faultOfReport(about)}`.trim();
}

function whatIsAsked(about: Case): string {
	if (anotherCardWaits(about))
		return "Its author changed it after you were asked. A yes to the old text only brings you the new one.";
	const { thing } = about;
	return thing !== null && isPull(thing) && thing.isUpdate
		? "An update by Dependabot: may an agent try its new packages?"
		: "Someone without write access wrote this: may an agent work on it?";
}

const UPDATE_WAITS = "An update by Dependabot. Other such questions are to be answered first.";
const STILL_WORKS_OUT = "GitHub still works out whether it can be merged.";

function whatFoundWaitsFor(about: Case): string {
	const { item, thing } = about;
	const itself = thing !== null && isPull(thing) ? whatThePullWaitsFor(about) : null;
	if (itself !== null) return itself;
	const blockers = blockersOf(about);
	if (blockers.length > 0) return `Waits for ${blockers.join(", ")}.`;
	if (anotherCardWaits(about)) return "You were asked about it already. The next card comes a day after the last one.";
	if (anOutsiderWroteItAndNobodySaidYes(about))
		return "Someone without write access wrote this. Other such questions are to be answered first.";
	if (anUpdateIsToBeAllowed(about)) return UPDATE_WAITS;
	return whatItWaitsFor(item.kind === "pull" ? "review" : "code", about);
}

function whatItWaitsFor(loop: Loop, about: Case): string {
	if (about.fullLine !== "" && about.loopsOn.includes(loop)) return about.fullLine;
	return about.freeAgents <= 0 ? "Waits for a free agent." : waitsToStart(loop, about);
}

function whatThePullWaitsFor(about: Case): string | null {
	const { checks } = pullOf(about);
	if (itsChecksAllowAReview(about)) return null;
	return checks === "red"
		? "Its checks fail. It is reviewed once they are green."
		: "Waits until its checks are done.";
}

/** As the pages call them. */
const LOOP_NAMES: Readonly<Record<Loop, string>> = { code: "Coding", review: "Reviewing", ship: "Shipping" };

function waitsFor(loop: Loop, { loopsOn }: Case): string {
	return loopsOn.includes(loop)
		? `Waits for ${LOOP_NAMES[loop]}.`
		: `Waits, since ${LOOP_NAMES[loop]} is switched off.`;
}

/** As `waitsFor`, for what begins with a folder of its own: the disk may have no room for that. */
function waitsToStart(loop: Loop, about: Case): string {
	const { noFolder, loopsOn } = about;
	return noFolder !== "" && loopsOn.includes(loop)
		? `Waits for room on the disk: ${noFolder}.`
		: waitsFor(loop, about);
}

function whatFindingsWaitFor(about: Case): string {
	if (isBeingBroughtUp(about)) return `GitHub merges what is new on ${pullOf(about).base} into it.`;
	if (itWaitsForItsTarget(about)) return `Waits until ${pullOf(about).base} is green again.`;
	if (itWaitsForGitHubsWord(about)) return STILL_WORKS_OUT;
	if (!pullOf(about).ours) return "The review found something. It isn't the factory's own, so its author repairs it.";
	if (anUpdateIsToBeAllowed(about) && about.freeCards <= 0) return UPDATE_WAITS;
	return `${whatIsToBeRepaired(about)} ${waitsToStart("ship", about)}`;
}

function whatIsToBeRepaired({ item: { sentBack, setupFails } }: Case): string {
	if (sentBack === "waiting") return "Sent back with a wish.";
	return setupFails === null
		? "Something is to be repaired."
		: "Its setup fails, though not on the branch it goes to: that is repaired before its review.";
}

function whatReadyWaitsFor(about: Case): string {
	const pull = pullOf(about);
	if (!pull.ours) return "The review passed. It isn't the factory's own, so a person merges it.";
	if (isBeingBroughtUp(about)) return whatFindingsWaitFor(about);
	// What was read before this review was posted says nothing about its comments yet. Of its checks it does.
	const isFresh = verdictOf(about) !== null;
	const hindrances = isFresh ? [whatItsChecksHold(pull)].filter(Boolean) : hindrancesOf(about);
	if (hindrances.length > 0) return `The review passed. Not merged yet: ${hindrances.join(", ")}.`;
	return pull.mergeState === "unknown"
		? `The review passed. ${STILL_WORKS_OUT}`
		: `The review passed. ${waitsFor("ship", about)}`;
}
