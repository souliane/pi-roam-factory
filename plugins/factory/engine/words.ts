// The sentences on the Board: what a piece of work waits for, and why it is stuck.

import {
	anOutsiderWroteItAndNobodySaidYes,
	type Case,
	faultOfReport,
	hindrancesOf,
	itIsTheRepairOfMainAndNobodyWasAsked,
	MOST_ROUNDS,
	nothingToDo,
	pullOf,
	theReviewFoundAWeakness,
	theReviewTellsOfOthersWork,
	verdictOf,
} from "./case.ts";
import type { Groundwork, Loop, State } from "./shapes.ts";
import { isPull, type Pull } from "./things.ts";

const PLAIN_NOTES: Partial<Record<State, string>> = {
	asked: "Someone without write access wrote this: may an agent work on it?",
	checking: "An agent looks whether it still makes sense, before anyone builds it.",
	building: "An agent builds it.",
	proposed: "Its pull request is open.",
	reviewing: "An agent reviews it.",
	fixing: "An agent repairs it.",
	"asked-to-merge": "Reviewed and ready: may it be merged?",
	merging: "It is being merged.",
	merged: "Merged.",
	declined: "A person said no.",
};

const DOUBTS: Readonly<Record<Groundwork["verdict"], string>> = {
	go: "Nothing speaks against it.",
	done: "It seems to be done already.",
	differently: "Another way may be better.",
	wait: "Something else should come first.",
	unclear: "It isn't clear what is wanted.",
};

/** What its check has against a wish, in general words: the reasons are for the card. */
export function doubtOf(groundwork: Groundwork | null): string {
	return DOUBTS[groundwork?.verdict ?? "unclear"];
}

/** `#12`, or a ticket's title. */
export function nameOf({ number, title }: Case["item"]): string {
	return number === null ? `“${title}”` : `#${number}`;
}

/** One sentence for the board. */
export function noteOf(about: Case): string {
	const { state } = about.item;
	switch (state) {
		case "asked-to-build":
			return doubtOf(about.item.groundwork);
		case "found":
			return whatFoundWaitsFor(about);
		case "ready":
			return whatReadyWaitsFor(about);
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

/** `about` is how things stood when it happened; `refusal`: what GitHub or git said. */
export function whyStuck(about: Case, refusal: string): string {
	if (refusal !== "") return refusal;
	if (itIsTheRepairOfMainAndNobodyWasAsked(about))
		return "Nothing is merged into it until its checks are green again.";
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

function whatRepairsDidNotSolve(about: Case): string {
	const hindrances = hindrancesOf(about);
	const why = hindrances.length === 0 ? "" : `: ${hindrances.join(", ")}`;
	if (about.item.rounds < MOST_ROUNDS && about.item.setupFails !== null)
		return "Its setup failed once more before its review, and its repair changed nothing. It works on the branch it goes to.";
	if (about.item.rounds < MOST_ROUNDS)
		return `Its repair left the commit as it was, and the review wants the same again${why}.`;
	return `After ${MOST_ROUNDS} rounds of repairs it still isn't ready${why}.`;
}

const BROUGHT_NOTHING: Partial<Record<State, string>> = {
	checking: "ended without saying whether to build it",
	building: "ended without a pull request",
	reviewing: "ended without a verdict",
};

function whatTheSessionsBrought(about: Case): string {
	const { state, tries } = about.item;
	const sessions = tries === 0 ? "One session" : `${tries + 1} sessions`;
	return `${sessions} ${BROUGHT_NOTHING[state] ?? "ended and left it as it was"}. ${faultOfReport(about)}`.trim();
}

function whatFoundWaitsFor(about: Case): string {
	const { item, thing, freeAgents } = about;
	const itself = thing !== null && isPull(thing) ? whatThePullWaitsFor(thing) : null;
	if (itself !== null) return itself;
	if (anOutsiderWroteItAndNobodySaidYes(about))
		return "Someone without write access wrote this. Other such questions are to be answered first.";
	if (freeAgents <= 0) return "Waits for a free agent.";
	return item.kind === "pull" ? waitsFor("review", about) : waitsFor("code", about);
}

function whatThePullWaitsFor({ draft, checks }: Pull): string | null {
	if (draft) return "A draft: the factory waits until it is ready for review.";
	if (checks === "running") return "Waits until its checks are done.";
	return checks === "red" ? "Its checks fail. It is reviewed once they are green." : null;
}

/** As the pages call them. */
const LOOP_NAMES: Readonly<Record<Loop, string>> = { code: "Coding", review: "Reviewing", ship: "Shipping" };

function waitsFor(loop: Loop, { loopsOn }: Case): string {
	return loopsOn.includes(loop)
		? `Waits for ${LOOP_NAMES[loop]}.`
		: `Waits, since ${LOOP_NAMES[loop]} is switched off.`;
}

function whatFindingsWaitFor(about: Case): string {
	if (!pullOf(about).ours) return "The review found something. It isn't the factory's own, so its author repairs it.";
	const what =
		about.item.setupFails === null
			? "Something is to be repaired."
			: "Its setup fails, though not on the branch it goes to: that is repaired before its review.";
	return `${what} ${waitsFor("ship", about)}`;
}

function whatReadyWaitsFor(about: Case): string {
	const pull = pullOf(about);
	if (!pull.ours) return "The review passed. It isn't the factory's own, so a person merges it.";
	// What was read before this review was posted says nothing about it yet.
	const hindrances = verdictOf(about) === null ? hindrancesOf(about) : [];
	if (hindrances.length > 0) return `The review passed. Not merged yet: ${hindrances.join(", ")}.`;
	return pull.mergeState === "unknown"
		? "The review passed. GitHub still works out whether it can be merged."
		: `The review passed. ${waitsFor("ship", about)}`;
}
