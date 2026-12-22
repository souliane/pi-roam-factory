// The one table of steps. Every step a piece of work can take is a row here; what has no row can't happen.
//
// Read a row as: work that is in one of the states `from` goes to the state `to` when this happens (`when`) and the
// question `only` is answered with yes; then the factory does what `and` says. The first row that fits is taken, and the
// table is asked again with the same event until no row fits.
//
// Two things hold for every row and are not repeated in it. Leaving a state in CARDS without an answer takes the card
// back. Leaving a state in TASKS because GitHub closed or merged the work stops its session.

import * as is from "./case.ts";
import { pull, work } from "./flow.generated.ts";
import type { Card, Item, State, Step, Task } from "./shapes.ts";

export type Event =
	| "seen open"
	| "merged on GitHub"
	| "closed or taken back"
	| "the session ended"
	| "a person says yes"
	| "a person says no"
	| "the code loop is due"
	| "the review loop is due"
	| "the ship loop is due"
	| "GitHub or git refused"
	| "GitHub isn't ready for it yet";

export type Deed =
	| "start a session"
	| "ask a person"
	| "open the pull request"
	| "post the review"
	| "merge exactly this commit"
	| "count a try"
	| "count a round"
	| "count from zero";

export type Row = {
	readonly from: readonly State[];
	readonly when: Event;
	readonly only: is.Question;
	readonly to: State;
	readonly and?: readonly Deed[];
};

/** In these states a session works. */
export const TASKS: Partial<Record<State, Task>> = { building: "code", reviewing: "review", fixing: "ship" };

/** In these states a person is asked. */
export const CARDS: Partial<Record<State, Card>> = { asked: "outsider", "asked-to-merge": "merge", stuck: "stuck" };

const ANY_WORK: readonly State[] = ["found", "asked", "building", "proposed", "stuck", "declined"];
const ABOUT_ONE_COMMIT: readonly State[] = ["found", "findings", "ready", "asked-to-merge", "merging", "stuck"];
const ANY_PULL: readonly State[] = [...ABOUT_ONE_COMMIT, "asked", "reviewing", "fixing", "declined"];

/** An issue with the label, or a ticket. */
export const WORK: readonly Row[] = [
	{ from: ANY_WORK, when: "closed or taken back", only: is.itsPullWasMerged, to: "merged" },
	{ from: ANY_WORK, when: "closed or taken back", only: is.always, to: "closed" },
	{ from: ["closed"], when: "seen open", only: is.itIsAnIssueAgain, to: "found", and: ["count from zero"] },
	{ from: ["merged"], when: "seen open", only: is.itWasReopenedAfterTheMerge, to: "found", and: ["count from zero"] },

	// May an agent start?
	{
		from: ["found"],
		when: "the code loop is due",
		only: is.itIsTheRepairOfMainAndNobodyWasAsked,
		to: "stuck",
		and: ["ask a person"],
	},
	{ from: ["found"], when: "the code loop is due", only: is.itsPullIsOpen, to: "proposed" },
	{
		from: ["found"],
		when: "the code loop is due",
		only: is.anOutsiderWroteItAndFewAreAskedAbout,
		to: "asked",
		and: ["ask a person"],
	},
	{
		from: ["found"],
		when: "the code loop is due",
		only: is.anAgentMayStart,
		to: "building",
		and: ["start a session"],
	},

	// The answer about an outsider's text
	{ from: ["asked"], when: "seen open", only: is.whatWasShownChanged, to: "found" },
	{ from: ["asked"], when: "a person says yes", only: is.always, to: "found" },
	{ from: ["asked"], when: "a person says no", only: is.always, to: "declined" },

	// A session built it, or not
	{ from: ["building"], when: "the session ended", only: is.itsPullIsOpen, to: "proposed", and: ["count from zero"] },
	{ from: ["building"], when: "the session ended", only: is.itsPullWasMerged, to: "merged" },
	{ from: ["building"], when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{
		from: ["building"],
		when: "the session ended",
		only: is.aPullRequestWasHandedIn,
		to: "proposed",
		and: ["open the pull request", "count from zero"],
	},
	{ from: ["building"], when: "the session ended", only: is.aTicketNeedsNothing, to: "closed" },
	{ from: ["building"], when: "the session ended", only: is.anIssueNeedsNothing, to: "stuck", and: ["ask a person"] },
	{ from: ["building"], when: "the session ended", only: is.triesAreLeft, to: "found", and: ["count a try"] },
	{
		from: ["building"],
		when: "the session ended",
		only: is.always,
		to: "stuck",
		and: ["count a try", "ask a person"],
	},
	{
		from: ["building", "proposed"],
		when: "GitHub or git refused",
		only: is.always,
		to: "stuck",
		and: ["ask a person"],
	},

	// Its pull request
	{ from: ["proposed"], when: "seen open", only: is.itsPullWasMerged, to: "merged" },
	{ from: ["proposed"], when: "seen open", only: is.itsPullIsGone, to: "stuck", and: ["ask a person"] },

	// How it goes on when it is stuck
	{ from: ["stuck"], when: "seen open", only: is.itsPullIsOpen, to: "proposed", and: ["count from zero"] },
	{ from: ["stuck"], when: "a person says yes", only: is.always, to: "found", and: ["count from zero"] },
	{ from: ["stuck"], when: "a person says no", only: is.always, to: "declined" },
];

/** An open pull request. */
export const PULL: readonly Row[] = [
	{ from: ANY_PULL, when: "merged on GitHub", only: is.always, to: "merged" },
	{ from: ANY_PULL, when: "closed or taken back", only: is.always, to: "closed" },
	{ from: ["closed"], when: "seen open", only: is.always, to: "found", and: ["count from zero"] },

	// What was known about an old commit is worth nothing
	{ from: ABOUT_ONE_COMMIT, when: "seen open", only: is.theHeadMoved, to: "found", and: ["count from zero"] },
	{
		from: ["declined"],
		when: "seen open",
		only: is.someoneTrustedMovedTheHead,
		to: "found",
		and: ["count from zero"],
	},

	// A review once its checks are done, or a repair first
	{
		from: ["found"],
		when: "the review loop is due",
		only: is.anOutsiderWroteItAndItsChecksAreFine,
		to: "asked",
		and: ["ask a person"],
	},
	{
		from: ["found"],
		when: "the review loop is due",
		only: is.itsChecksAreFineAndAnAgentMayStart,
		to: "reviewing",
		and: ["start a session"],
	},
	{ from: ["found"], when: "the ship loop is due", only: is.itIsOursAndBroken, to: "findings" },

	// The answer about an outsider's text
	{ from: ["asked"], when: "seen open", only: is.whatWasShownChanged, to: "found" },
	{ from: ["asked"], when: "a person says yes", only: is.always, to: "found" },
	{ from: ["asked"], when: "a person says no", only: is.always, to: "declined" },

	// What the review said
	{ from: ["reviewing"], when: "the session ended", only: is.theHeadMoved, to: "found", and: ["count from zero"] },
	{ from: ["reviewing"], when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{
		from: ["reviewing"],
		when: "the session ended",
		only: is.theReviewFoundAWeakness,
		to: "stuck",
		and: ["post the review", "ask a person"],
	},
	{
		from: ["reviewing"],
		when: "the session ended",
		only: is.theReviewTellsOfOthersWork,
		to: "stuck",
		and: ["post the review", "ask a person"],
	},
	{ from: ["reviewing"], when: "the session ended", only: is.theReviewPassed, to: "ready", and: ["post the review"] },
	{
		from: ["reviewing"],
		when: "the session ended",
		only: is.theReviewFoundSomething,
		to: "findings",
		and: ["post the review"],
	},
	{ from: ["reviewing"], when: "the session ended", only: is.triesAreLeft, to: "found", and: ["count a try"] },
	{
		from: ["reviewing"],
		when: "the session ended",
		only: is.always,
		to: "stuck",
		and: ["count a try", "ask a person"],
	},
	{
		from: ["reviewing"],
		when: "GitHub isn't ready for it yet",
		only: is.triesAreLeft,
		to: "found",
		and: ["count a try"],
	},
	{
		from: ["reviewing"],
		when: "GitHub isn't ready for it yet",
		only: is.always,
		to: "stuck",
		and: ["count a try", "ask a person"],
	},

	// Something to repair
	{ from: ["findings"], when: "seen open", only: is.nothingIsLeftToRepair, to: "found" },
	{
		from: ["findings"],
		when: "the ship loop is due",
		only: is.itIsOursAndHadAllItsRounds,
		to: "stuck",
		and: ["ask a person"],
	},
	{
		from: ["findings"],
		when: "the ship loop is due",
		only: is.itIsOursAndWasSentBackAtTheSameCommit,
		to: "stuck",
		and: ["ask a person"],
	},
	{
		from: ["findings"],
		when: "the ship loop is due",
		only: is.itIsOursAndAnAgentMayStart,
		to: "fixing",
		and: ["start a session"],
	},

	// A session repaired it, or not
	{ from: ["fixing"], when: "the session ended", only: is.theHeadMoved, to: "found", and: ["count a round"] },
	{
		from: ["fixing"],
		when: "the session ended",
		only: is.everythingIsRepairedOrAnswered,
		to: "found",
		and: ["count a round"],
	},
	{ from: ["fixing"], when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{ from: ["fixing"], when: "the session ended", only: is.triesAreLeft, to: "findings", and: ["count a try"] },
	{ from: ["fixing"], when: "the session ended", only: is.always, to: "stuck", and: ["count a try", "ask a person"] },

	// May it be merged?
	{ from: ["ready"], when: "the ship loop is due", only: is.itIsOursAndNeedsWork, to: "findings" },
	{
		from: ["ready"],
		when: "the ship loop is due",
		only: is.itMayBeMergedWithoutAsking,
		to: "merging",
		and: ["merge exactly this commit"],
	},
	{
		from: ["ready"],
		when: "the ship loop is due",
		only: is.itMayBeMerged,
		to: "asked-to-merge",
		and: ["ask a person"],
	},

	// The answer about the merge
	{ from: ["asked-to-merge"], when: "seen open", only: is.itMayNotBeMerged, to: "ready" },
	{
		from: ["asked-to-merge"],
		when: "a person says yes",
		only: is.always,
		to: "merging",
		and: ["merge exactly this commit"],
	},
	{ from: ["asked-to-merge"], when: "a person says no", only: is.always, to: "declined" },
	{ from: ["merging"], when: "seen open", only: is.always, to: "ready" },
	{
		from: ["merging"],
		when: "GitHub isn't ready for it yet",
		only: is.triesAreLeft,
		to: "ready",
		and: ["count a try"],
	},
	{
		from: ["merging"],
		when: "GitHub isn't ready for it yet",
		only: is.always,
		to: "stuck",
		and: ["count a try", "ask a person"],
	},

	// How it goes on when it is stuck
	{
		from: ["stuck"],
		when: "a person says yes",
		only: is.itIsOursAndNeedsWork,
		to: "findings",
		and: ["count from zero"],
	},
	{ from: ["stuck"], when: "a person says yes", only: is.itPassedAndTheOwnerKnows, to: "ready" },
	{
		from: ["stuck"],
		when: "a person says yes",
		only: is.aWeaknessIsKnown,
		to: "findings",
		and: ["count from zero"],
	},
	{ from: ["stuck"], when: "a person says yes", only: is.always, to: "found", and: ["count from zero"] },
	{ from: ["stuck"], when: "a person says no", only: is.always, to: "declined" },
	{
		from: ["reviewing", "findings", "fixing", "ready", "merging"],
		when: "GitHub or git refused",
		only: is.always,
		to: "stuck",
		and: ["ask a person"],
	},
];

/** Who makes an event happen. */
const BY: Partial<Record<Event, Step["by"]>> = {
	"the session ended": "agent",
	"a person says yes": "person",
	"a person says no": "person",
	"the code loop is due": "factory",
	"the review loop is due": "factory",
	"the ship loop is due": "factory",
};

/** `row` as a step of the history. */
export function stepOf(row: Row, { key, state }: Pick<Item, "key" | "state">, note: string): Step {
	const { when, to } = row;
	return { key, from: state, to, when, only: reasonOf(row), by: BY[when] ?? "GitHub", note };
}

/** The question of `row` in words: from the generated table, since a build shortens the names of functions. */
function reasonOf(row: Row): string {
	const rows = WORK.includes(row) ? { mine: WORK, words: work } : { mine: PULL, words: pull };
	return rows.words[rows.mine.indexOf(row)]?.only ?? "";
}

/** The step this work takes now, if any. */
export function nextRow(event: Event, about: is.Case): Row | undefined {
	const table = about.item.kind === "pull" ? PULL : WORK;
	return table.find((row) => row.when === event && row.from.includes(about.item.state) && row.only(about));
}
