// The steps of work that isn't on GitHub yet (`Item.unsent`), a table like the two in flow.ts. It is read here, repaired
// here, and then exactly what was read is sent. Only the factory's own work comes here, in a private repository until it has
// a pull request.

import * as is from "./case.ts";
import * as here from "./case-here.ts";
import * as repairs from "./case-repairs.ts";
import type { Row } from "./row.ts";
import type { State } from "./shapes.ts";

const REVIEWS: readonly State[] = ["reviewing", "second-look"];
/** It passed, and is being sent. */
const SENDING: readonly State[] = ["proposed", "found"];
/** It passed, too, and waits for its turn. */
const PASSED: readonly State[] = ["ready", ...SENDING];
const ANY: readonly State[] = ["built", ...REVIEWS, "findings", "fixing", "ready", ...SENDING, "aside", "stuck"];
/** "built": the branch of its repair isn't fit to make its commit of. */
const CLASHING: readonly State[] = ["built", "ready", ...REVIEWS];

export const HERE: readonly Row[] = [
	{ from: ANY, when: "merged on GitHub", only: is.always, to: "merged" },
	{ from: ANY, when: "closed or taken back", only: is.always, to: "closed" },
	{
		from: ANY,
		when: "seen open",
		only: is.itsAuthorLostWriteAccess,
		to: "found",
		and: ["forget what isn't on GitHub", "count from zero"],
	},
	{
		from: ANY,
		when: "somebody pushed meanwhile",
		only: is.always,
		to: "found",
		and: ["forget what isn't on GitHub", "count from zero"],
	},

	// Its one commit is made, or there was nothing to make it of
	{
		from: ["built"],
		when: "its commit is made",
		only: here.nothingWasCommittedAndTriesAreLeft,
		to: "found",
		and: ["forget what isn't on GitHub", "count a try"],
	},
	{
		from: ["built"],
		when: "its commit is made",
		only: here.itsRepairBroughtNothingAndTriesAreLeft,
		to: "findings",
		and: ["count a try"],
	},
	{ from: ["built"], when: "its commit is made", only: here.itBroughtNothing, to: "aside", and: ["count a try"] },

	// An update whose versions changed meanwhile is no longer what a person said yes to
	{
		from: ["built"],
		when: "Reviewing is due",
		only: is.anUpdateIsToBeAllowed,
		to: "found",
		and: ["forget what isn't on GitHub", "count from zero"],
	},

	// It is read here
	{
		from: ["built"],
		when: "Reviewing is due",
		only: is.itPassedOnceAndAnAgentMayLookAgain,
		to: "second-look",
		and: ["start a session"],
	},
	{
		from: ["built"],
		when: "Reviewing is due",
		only: is.itsChecksAllowAReviewAndAnAgentMayStart,
		to: "reviewing",
		and: ["start a session"],
	},
	{ from: REVIEWS, when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{
		from: ["reviewing"],
		when: "the session ended",
		only: is.itPassedOnceAndIsLookedAtTwice,
		to: "built",
		and: ["keep the review here"],
	},
	{
		from: REVIEWS,
		when: "the session ended",
		only: here.itIsNewAndPassedAndEverybodyCanReadIt,
		to: "proposed",
		and: ["keep the review here", "send exactly this commit", "open the pull request"],
	},
	{
		from: REVIEWS,
		when: "the session ended",
		only: here.itIsNewAndTheReviewPassed,
		to: "ready",
		and: ["keep the review here"],
	},
	{
		from: ["ready"],
		when: "Shipping is due",
		only: here.itIsExactlyWhatWasRead,
		to: "proposed",
		and: ["send exactly this commit", "open the pull request"],
	},
	{ from: CLASHING, when: "it conflicts with what goes before it", only: is.always, to: "findings" },
	{
		from: REVIEWS,
		when: "the session ended",
		only: is.theReviewPassed,
		to: "found",
		and: ["keep the review here", "send exactly this commit"],
	},
	{
		from: REVIEWS,
		when: "the session ended",
		only: is.theReviewFoundSomething,
		to: "findings",
		and: ["keep the review here"],
	},
	{ from: REVIEWS, when: "the session ended", only: is.triesAreLeft, to: "built", and: ["count a try"] },
	{ from: REVIEWS, when: "the session ended", only: is.always, to: "aside", and: ["count a try"] },

	// It is repaired here
	{ from: ["findings"], when: "Shipping is due", only: repairs.itIsOursAndHadAllItsRounds, to: "aside" },
	{ from: ["findings"], when: "Shipping is due", only: repairs.itIsOursAndWasSentBackAtTheSameCommit, to: "aside" },
	{
		from: ["findings"],
		when: "Shipping is due",
		only: is.itIsOursAndAnAgentMayStart,
		to: "fixing",
		and: ["start a session"],
	},
	{ from: ["fixing"], when: "the session ended", only: is.aPersonStoppedIt, to: "stuck", and: ["ask a person"] },
	{
		from: ["fixing"],
		when: "the session ended",
		only: here.itsRepairIsReadHereFirst,
		to: "built",
		and: ["make the one commit", "count a round"],
	},
	{ from: ["fixing"], when: "the session ended", only: is.triesAreLeft, to: "findings", and: ["count a try"] },
	{ from: ["fixing"], when: "the session ended", only: is.always, to: "aside", and: ["count a try"] },

	// What the factory itself finds in it, and what only a person may send
	{ from: ["built", ...PASSED], when: "a text must not go onto GitHub", only: is.always, to: "findings" },
	{ from: ["built", ...PASSED], when: "it can never be sent", only: is.always, to: "stuck", and: ["ask a person"] },
	{ from: PASSED, when: "it isn't what was read", only: is.always, to: "built" },
	{ from: SENDING, when: "only a person may send it", only: is.always, to: "stuck", and: ["ask a person"] },
	{
		from: ["built", "reviewing", "second-look", "findings", "fixing", ...PASSED],
		when: "GitHub or git refused",
		only: is.always,
		to: "aside",
	},

	// What stepped aside is tried again by itself, and only then a person is asked
	{
		from: ["aside"],
		when: "seen open",
		only: here.itsCommitIsStillToBeMadeAndItIsTime,
		to: "built",
		and: ["make the one commit", "count a second try"],
	},
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.othersRepairedWhatItLacked,
		to: "built",
		and: ["go on after others repaired it"],
	},
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itIsTimeToTryAgainAndItNeedsWork,
		to: "findings",
		and: ["count a second try"],
	},
	{ from: ["aside"], when: "seen open", only: repairs.itIsTimeToTryAgain, to: "built", and: ["count a second try"] },
	{
		from: ["aside"],
		when: "seen open",
		only: repairs.itWasTriedAgainOftenEnoughAndACardMayCome,
		to: "stuck",
		and: ["ask a person"],
	},
	{
		from: ["stuck"],
		when: "a person lets it go",
		only: here.itIsNew,
		to: "proposed",
		and: ["let this commit go", "send exactly this commit", "open the pull request"],
	},
	{
		from: ["stuck"],
		when: "a person lets it go",
		only: is.always,
		to: "found",
		and: ["let this commit go", "send exactly this commit"],
	},
	// Their words are no yes: it is repaired, read again, and asked about again
	{ from: ["stuck"], when: "sent back with a wish", only: is.always, to: "findings", and: ["count from zero"] },
	{
		from: ["stuck", "aside"],
		when: "a person says yes",
		only: here.itsCommitIsStillToBeMade,
		to: "built",
		and: ["make the one commit", "count from zero"],
	},
	{
		from: ["stuck", "aside"],
		when: "a person says yes",
		only: is.itIsOursAndNeedsWork,
		to: "findings",
		and: ["count from zero"],
	},
	{ from: ["stuck", "aside"], when: "a person says yes", only: is.always, to: "built", and: ["count from zero"] },
	{ from: ["stuck", "aside"], when: "a person says no", only: is.always, to: "declined" },
];
