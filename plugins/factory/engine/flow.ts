// The table of steps, with that of work that isn't on GitHub yet beside it (`flow-here.ts`). Every step a piece of work can take is a row here; what has no row can't happen.
//
// Read a row as: work that is in one of the states `from` goes to the state `to` when this happens (`when`) and the
// question `only` is answered with yes; then the factory does what `and` says. The first row that fits is taken, and the
// table is asked again with the same event until no row fits.
//
// Two things hold for every row and are not repeated in it. Leaving a state in CARDS without an answer takes the card
// back; the one that asks to merge stays for a person's words while the factory works on (`takingBack`). Leaving a state in
// TASKS because of what GitHub shows stops its session.

import * as is from "./case.ts";
import * as here from "./case-here.ts";
import * as repairs from "./case-repairs.ts";
import { pull, here as unsent, work } from "./flow.generated.ts";
import { EMPTY_ASKED, EMPTY_FOUND } from "./flow-empty.ts";
import { HERE } from "./flow-here.ts";
import { BY, type Event, type Row } from "./row.ts";
import type { Card, Item, State, Step, Task } from "./shapes.ts";
import type { Trouble } from "./trouble.ts";

export type { Deed, Event, Row } from "./row.ts";

/** In these states a session works. */
export const TASKS: Partial<Record<State, Task>> = {
	building: "code",
	reviewing: "review",
	"second-look": "second",
	fixing: "ship",
};

/** In these states a person is asked. */
export const CARDS: Partial<Record<State, Card>> = {
	asked: "outsider",
	"asked-to-merge": "merge",
	stuck: "stuck",
};

const ANY_WORK: readonly State[] = ["found", "asked", "building", "proposed", "aside", "stuck", "declined"];
const ABOUT_ONE_COMMIT: readonly State[] = [
	"found",
	"findings",
	"ready",
	"asked-to-merge",
	"merging",
	"aside",
	"stuck",
];
const REVIEWS: readonly State[] = ["reviewing", "second-look"];
const ANY_PULL: readonly State[] = [...ABOUT_ONE_COMMIT, "asked", ...REVIEWS, "fixing", "declined"];

/** An issue with the label, or a ticket. */
export const WORK: readonly Row[] = [
	{ from: ANY_WORK, when: "closed or taken back", only: is.itsPullWasMerged, to: "merged" },
	{ from: ANY_WORK, when: "closed or taken back", only: is.always, to: "closed" },
	{ from: ["closed"], when: "seen open", only: is.itIsAnIssueAgain, to: "found", and: ["count from zero"] },
	{ from: ["merged"], when: "seen open", only: is.itWasReopenedAfterTheMerge, to: "found", and: ["count from zero"] },

	// Its agent was started for the words of somebody trusted
	{
		from: ["building"],
		when: "seen open",
		only: is.itsAuthorLostWriteAccess,
		to: "found",
		and: ["count from zero"],
	},

	// May an agent start?
	{ from: ["found"], when: "Coding is due", only: is.itsPullIsOpen, to: "proposed" },
	{
		from: ["found"],
		when: "Coding is due",
		only: is.nothingBlocksItAndAnOutsiderWroteItAndACardMayCome,
		to: "asked",
		and: ["ask a person"],
	},
	{
		from: ["found"],
		when: "Coding is due",
		only: is.nothingBlocksItAndAnAgentMayStart,
		to: "building",
		and: ["start a session"],
	},

	// The answer about an outsider's text
	{ from: ["asked"], when: "seen open", only: is.nobodyHasToBeAskedAnyMore, to: "found" },
	{ from: ["asked"], when: "seen open", only: is.whatWasShownChangedAndACardMayCome, to: "found" },
	{ from: ["asked"], when: "a person says yes", only: is.always, to: "found" },
	{ from: ["asked"], when: "a person says no", only: is.always, to: "declined" },

	// A session built it, or not
	{ from: ["building"], when: "the session ended", only: is.itsPullIsOpen, to: "proposed", and: ["count from zero"] },
	{ from: ["building"], when: "the session ended", only: is.itsPullWasMerged, to: "merged" },
	{ from: ["building"], when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	// In a public repository it goes on in the table of what isn't on GitHub yet
	{
		from: ["building"],
		when: "the session ended",
		only: here.itsWorkIsReadHereFirst,
		to: "built",
		and: ["make the one commit"],
	},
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
		to: "aside",
		and: ["count a try"],
	},
	{ from: ["building", "proposed"], when: "GitHub or git refused", only: is.always, to: "aside" },
	{
		from: ["building", "proposed"],
		when: "a text must not go onto GitHub",
		only: is.always,
		to: "stuck",
		and: ["ask a person"],
	},

	// Its pull request
	{ from: ["proposed"], when: "seen open", only: is.itsPullWasMerged, to: "merged" },
	{ from: ["proposed"], when: "seen open", only: is.itsPullWasClosed, to: "declined" },
	{ from: ["proposed"], when: "seen open", only: is.itsPullIsGone, to: "aside" },
	{ from: ["declined"], when: "seen open", only: is.itsPullIsOpen, to: "proposed", and: ["count from zero"] },

	// What stepped aside is tried again by itself, and only then a person is asked
	{ from: ["aside"], when: "seen open", only: is.itsPullIsOpen, to: "proposed", and: ["count from zero"] },
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itIsTimeToTryAgain,
		to: "found",
		and: ["count a second try"],
	},
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itWasTriedAgainOftenEnoughAndACardMayCome,
		to: "stuck",
		and: ["ask a person"],
	},

	// How it goes on when it is stuck. The card of what stepped aside is one for all, so its answer is, too.
	{ from: ["stuck"], when: "seen open", only: is.itsPullIsOpen, to: "proposed", and: ["count from zero"] },
	{ from: ["stuck", "aside"], when: "a person says yes", only: is.always, to: "found", and: ["count from zero"] },
	{ from: ["stuck", "aside"], when: "a person says no", only: is.always, to: "declined" },
];

/** An open pull request. */
export const PULL: readonly Row[] = [
	{ from: ANY_PULL, when: "merged on GitHub", only: is.always, to: "merged" },
	{ from: ANY_PULL, when: "closed or taken back", only: is.always, to: "closed" },
	{ from: ["closed"], when: "seen open", only: is.always, to: "found", and: ["count from zero"] },

	// What was known about an old commit is worth nothing. Only what GitHub itself merged into it is no fresh start.
	{ from: ABOUT_ONE_COMMIT, when: "seen open", only: is.gitHubBroughtItUp, to: "found" },
	{ from: ABOUT_ONE_COMMIT, when: "seen open", only: is.theHeadMoved, to: "found", and: ["count from zero"] },
	{
		from: ["declined"],
		when: "seen open",
		only: is.someoneTrustedMovedTheHead,
		to: "found",
		and: ["count from zero"],
	},

	// Its agent was started for the change of somebody trusted
	{
		from: [...REVIEWS, "fixing"],
		when: "seen open",
		only: is.itsAuthorLostWriteAccess,
		to: "found",
		and: ["count from zero"],
	},

	// Nobody reads, repairs or merges what changes nothing
	...EMPTY_FOUND,

	// It was read before it was sent, so nobody reads it again
	{ from: ["found"], when: "Reviewing is due", only: here.itWasReadHere, to: "ready", and: ["say that it was read"] },
	{ from: ["found"], when: "Shipping is due", only: here.itWasReadHere, to: "ready", and: ["say that it was read"] },

	// A review, also while its checks run, or first the repair of what is red
	{
		from: ["found"],
		when: "Reviewing is due",
		only: is.anOutsiderWroteItAndItsChecksAreFine,
		to: "asked",
		and: ["ask a person"],
	},
	{
		from: ["found"],
		when: "Reviewing is due",
		only: is.itIsAnUpdateAndItsChecksAreFine,
		to: "asked",
		and: ["ask a person"],
	},
	{
		from: ["found"],
		when: "Reviewing is due",
		only: is.itPassedOnceAndAnAgentMayLookAgain,
		to: "second-look",
		and: ["start a session"],
	},
	{
		from: ["found"],
		when: "Reviewing is due",
		only: is.itsChecksAllowAReviewAndAnAgentMayStart,
		to: "reviewing",
		and: ["start a session"],
	},
	{ from: ["found"], when: "Shipping is due", only: is.itIsOursAndBroken, to: "findings" },

	// The answer about an outsider's text or an update
	{ from: ["asked"], when: "seen open", only: is.nobodyHasToBeAskedAnyMore, to: "found" },
	{ from: ["asked"], when: "seen open", only: is.whatWasShownChangedAndACardMayCome, to: "found" },
	{ from: ["asked"], when: "a person says yes", only: is.always, to: "found" },
	{ from: ["asked"], when: "a person says no", only: is.always, to: "declined" },

	// What the review said
	{ from: REVIEWS, when: "the session ended", only: is.theHeadMoved, to: "found", and: ["count from zero"] },
	{ from: REVIEWS, when: "the session ended", only: is.onlyItsOwnSetupFails, to: "findings" },
	{ from: REVIEWS, when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{
		from: REVIEWS,
		when: "the session ended",
		only: is.theReviewFoundAWeakness,
		to: "stuck",
		and: ["post the review", "ask a person"],
	},
	{
		from: ["reviewing"],
		when: "the session ended",
		only: is.itPassedOnceAndIsLookedAtTwice,
		to: "found",
		and: ["post the review"],
	},
	{
		from: REVIEWS,
		when: "the session ended",
		only: is.theReviewTellsOfOthersWork,
		to: "stuck",
		and: ["post the review", "ask a person"],
	},
	{ from: REVIEWS, when: "the session ended", only: is.theReviewPassed, to: "ready", and: ["post the review"] },
	{
		from: REVIEWS,
		when: "the session ended",
		only: is.theReviewFoundSomething,
		to: "findings",
		and: ["post the review"],
	},
	{ from: REVIEWS, when: "the session ended", only: is.triesAreLeft, to: "found", and: ["count a try"] },
	{ from: REVIEWS, when: "the session ended", only: is.always, to: "aside", and: ["count a try"] },
	{
		from: REVIEWS,
		when: "GitHub isn't ready for it yet",
		only: is.triesAreLeft,
		to: "found",
		and: ["count a try"],
	},
	{ from: REVIEWS, when: "GitHub isn't ready for it yet", only: is.always, to: "aside", and: ["count a try"] },

	// Something to repair
	{ from: ["findings"], when: "seen open", only: is.nothingIsLeftToRepair, to: "found" },
	{
		from: ["findings"],
		when: "Shipping is due",
		only: is.itIsOursAndMayLackOnlyWhatIsNewOnItsTarget,
		to: "findings",
		and: ["bring it up to date"],
	},
	{ from: ["findings"], when: "Shipping is due", only: repairs.itIsOursAndHadAllItsRounds, to: "aside" },
	{ from: ["findings"], when: "Shipping is due", only: repairs.itIsOursAndWasSentBackAtTheSameCommit, to: "aside" },
	{
		from: ["findings"],
		when: "Shipping is due",
		only: is.itIsAnUpdateAndFewAreAskedAbout,
		to: "asked",
		and: ["ask a person"],
	},
	{
		from: ["findings"],
		when: "Shipping is due",
		only: is.itIsOursAndAnAgentMayStart,
		to: "fixing",
		and: ["start a session"],
	},

	// A session repaired it, or not. What a person sent it back for counts as no round.
	{
		from: ["fixing"],
		when: "the session ended",
		only: here.itsRepairIsReadHereFirst,
		to: "built",
		and: ["make the one commit", "count a round"],
	},
	{
		from: ["fixing"],
		when: "the session ended",
		only: is.theWishWasMet,
		to: "found",
		and: ["take the wish as done"],
	},
	{ from: ["fixing"], when: "the session ended", only: is.theHeadMoved, to: "found", and: ["count a round"] },
	{
		from: ["fixing"],
		when: "the session ended",
		only: is.everythingIsRepairedOrAnswered,
		to: "found",
		and: ["count a round"],
	},
	{ from: ["fixing"], when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{ from: ["fixing"], when: "the session ended", only: repairs.onlyItsChecksTurnedRedMeanwhile, to: "aside" },
	{ from: ["fixing"], when: "the session ended", only: is.triesAreLeft, to: "findings", and: ["count a try"] },
	{ from: ["fixing"], when: "the session ended", only: is.always, to: "aside", and: ["count a try"] },

	// May it be merged?
	{ from: ["ready"], when: "Shipping is due", only: is.itIsOursAndNeedsWork, to: "findings" },
	{ from: ["ready"], when: "Shipping is due", only: is.itMayLackAMerge, to: "ready", and: ["bring it up to date"] },
	{
		from: ["ready"],
		when: "Shipping is due",
		only: is.itMayBeMergedWithoutAsking,
		to: "merging",
		and: ["merge exactly this commit"],
	},
	{
		from: ["ready"],
		when: "Shipping is due",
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
	// Not on “seen open”, which a look takes before it hears the answers: a “Not now” has to count first
	{
		from: ["asked-to-merge"],
		when: "Shipping is due",
		only: is.itMayBeMergedWithoutAsking,
		to: "merging",
		and: ["merge exactly this commit"],
	},
	// Also when a new commit or a conflict took the card back while the person wrote
	{
		from: ["asked-to-merge", "found", "ready"],
		when: "sent back with a wish",
		only: is.itIsOursToChange,
		to: "findings",
		and: ["count from zero"],
	},
	{ from: ["merging"], when: "seen open", only: is.always, to: "ready" },
	{
		from: ["merging"],
		when: "GitHub isn't ready for it yet",
		only: is.triesAreLeft,
		to: "ready",
		and: ["count a try"],
	},
	{ from: ["merging"], when: "GitHub isn't ready for it yet", only: is.always, to: "aside", and: ["count a try"] },

	// What stepped aside is tried again by itself, and only then a person is asked
	{
		from: ["aside", "stuck"],
		when: "seen open",
		only: repairs.itIsOursAndAPersonWroteOnIt,
		to: "findings",
		and: ["take up a new word"],
	},
	{
		from: ["aside", "stuck"],
		when: "seen open",
		only: repairs.othersRepairedWhatItLacked,
		to: "found",
		and: ["go on after others repaired it"],
	},
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itIsTimeToTryAgainAndItNeedsWork,
		to: "findings",
		and: ["count a second try"],
	},
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itIsTimeToTryAgain,
		to: "found",
		and: ["count a second try"],
	},
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itWasTriedAgainOftenEnoughAndACardMayCome,
		to: "stuck",
		and: ["ask a person"],
	},

	// How it goes on when it is stuck. The card of what stepped aside is one for all, so its answer is, too.
	...EMPTY_ASKED,
	{
		from: ["stuck", "aside"],
		when: "a person says yes",
		only: is.itIsOursAndNeedsWork,
		to: "findings",
		and: ["count from zero"],
	},
	{ from: ["stuck", "aside"], when: "a person says yes", only: is.itPassedAndTheOwnerKnows, to: "ready" },
	{
		from: ["stuck", "aside"],
		when: "a person says yes",
		only: is.aWeaknessIsKnown,
		to: "findings",
		and: ["count from zero"],
	},
	{ from: ["stuck", "aside"], when: "a person says yes", only: is.always, to: "found", and: ["count from zero"] },
	{ from: ["stuck", "aside"], when: "a person says no", only: is.always, to: "declined" },
	// Words alone on the card about somebody else's pull request are no “I told its author”: it is reviewed with them
	{
		from: ["stuck", "aside"],
		when: "sent back with a wish",
		only: is.itIsNotOursAndTheOwnerWasTold,
		to: "found",
		and: ["count from zero"],
	},
	{
		from: ["found", ...REVIEWS, "findings", "fixing", "ready", "merging"],
		when: "GitHub or git refused",
		only: is.always,
		to: "aside",
	},
	{
		from: ["found", ...REVIEWS, "findings", "fixing", "ready", "merging"],
		when: "a text must not go onto GitHub",
		only: is.always,
		to: "stuck",
		and: ["ask a person"],
	},
];

/** What a refusal is: our own look at a text, or GitHub's and git's word. */
export function refusalOf({ isOurs }: Pick<Trouble, "isOurs">): Event {
	return isOurs ? "a text must not go onto GitHub" : "GitHub or git refused";
}

export function isARefusal(event: Event): boolean {
	return event === refusalOf({ isOurs: true }) || event === refusalOf({ isOurs: false });
}

/** `row` as a step of the history. */
export function stepOf(row: Row, { key, state }: Pick<Item, "key" | "state">, note: string): Step {
	const { when, to } = row;
	return { key, from: state, to, when, only: reasonOf(row), by: BY[when] ?? "GitHub", note };
}

/** The question of `row` in words: from the generated table, since a build shortens the names of functions. */
function reasonOf(row: Row): string {
	const tables = [
		{ mine: WORK, words: work },
		{ mine: PULL, words: pull },
		{ mine: HERE, words: unsent },
	];
	const its = tables.find(({ mine }) => mine.includes(row));
	return its?.words[its.mine.indexOf(row)]?.only ?? "";
}

/** The step this work takes now, if any. */
export function nextRow(event: Event, about: is.Case): Row | undefined {
	const { kind, unsent: isHere } = about.item;
	const onGitHub = kind === "pull" ? PULL : WORK;
	return (isHere === null ? onGitHub : HERE).find(
		(row) => row.when === event && row.from.includes(about.item.state) && row.only(about),
	);
}
