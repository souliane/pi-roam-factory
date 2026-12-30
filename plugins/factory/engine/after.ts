// What a step leaves on a piece of work: what is known of its commit, of its repairs, and of being tried again.

import { type Case, itPassedOnceAndIsLookedAtTwice, pullOf, verdictOf } from "./case.ts";
import {
	aWordIsNew,
	isMarkedAsAClash,
	itsRepairsAreOver,
	lacksRepairAfter,
	MOST_CONFLICT_REPAIRS,
	MOST_ROUNDS,
	onlyItsConflictIsToRepair,
	roundsSoFar,
	wasTriedOftenEnough,
} from "./case-repairs.ts";
import { type Deed, type Event, isARefusal, type Row, TASKS } from "./flow.ts";
import { foundIn, sumOf } from "./here.ts";
import { withoutTheWord } from "./privacy.ts";
import { isAnAnswer } from "./row.ts";
import { DONE, type Item, judges, type State } from "./shapes.ts";
import { fingerprintOf, type Issue, isPull, newestWordOf, type Pull } from "./things.ts";
import { noteOf, whatAsideWaitsFor, whyStuck } from "./words.ts";

/** What is left gets the next card. */
const MOST_ON_A_CARD = 10;

type Taken = { readonly to: State; readonly and: readonly Deed[]; readonly event: Event; readonly said: string };

type Left = Pick<
	Item,
	| "lacksRepair"
	| "resumedAt"
	| "conflictRepairs"
	| "whyAside"
	| "secondTries"
	| "asideAt"
	| "conflictAt"
	| "broughtUpFrom"
	| "alsoAsked"
>;

/** It is asked about because it had stepped aside, and all else that had stands on its card, too. */
export function isAsidesCard({ state, alsoAsked }: Item): boolean {
	return state === "stuck" && alsoAsked !== null;
}

/** What else its card named and still is as it was then. */
export function namedOnItsCard({ item, alsoAside }: Pick<Case, "item" | "alsoAside">): readonly Item[] {
	const isAsItWas = ({ key, since }: Item) =>
		item.alsoAsked?.includes(key) && Date.parse(since) <= Date.parse(item.since);
	return alsoAside.filter(isAsItWas);
}

/**
 * What else of `items` stepped aside for good, and whether one card may ask about all of that now. The repair of a red
 * default branch has a card of its own, which waits for no other: nothing is merged until then. `alone`: the keys of the
 * pull requests that have such a card.
 */
export function asideBeside(
	item: Item,
	items: readonly Item[],
	alone: ReadonlySet<string>,
): Pick<Case, "alsoAside" | "mayAskAboutAside"> {
	const isAlone = ({ kind, key }: Item) => kind === "main" || alone.has(key);
	if (isAlone(item)) return { alsoAside: [], mayAskAboutAside: true };
	const others = items.filter((each) => each.key !== item.key && !isAlone(each));
	const tried = others.filter(wasTriedOftenEnough);
	return {
		alsoAside: tried.filter(({ state }) => state === "aside").slice(0, MOST_ON_A_CARD),
		mayAskAboutAside: !(others.some(isAsidesCard) || tried.some(({ state }) => TASKS[state])),
	};
}

export function asideAfter({ to, and, event, said }: Taken, about: Case): Left {
	const { item, mainNow, alsoAside } = about;
	const isAskedAbout = to === "stuck" && item.state === "aside";
	const again = item.secondTries + (and.includes("count a second try") ? 1 : 0);
	return {
		whyAside: to === "aside" ? allReasons(item, withoutTheWord(whyStuck(about, said))) : item.whyAside,
		// Over its whole life, or since a person had a say: else it would be tried for ever.
		secondTries: isAnAnswer(event) ? 0 : again,
		asideAt: to === "aside" ? mainNow : null,
		lacksRepair: lacksRepairAfter(to, isARefusal(event), about),
		resumedAt: and.includes("go on after others repaired it") ? item.head : item.resumedAt,
		conflictAt: conflictAfter(to, and, event, about),
		conflictRepairs: conflictRepairsAfter(to, and, event, about),
		broughtUpFrom: broughtUpAfter(and, event, about),
		alsoAsked: isAskedAbout ? alsoAside.map(({ key }) => key) : null,
	};
}

const BEFORE = " Before that: ";

/** The newest first, and each once: whoever tries it last, and a person, has to know what was tried. */
function allReasons({ whyAside, secondTries }: Item, why: string): string {
	if (whyAside === null || secondTries === 0) return why;
	return [...new Set([why, ...whyAside.split(BEFORE)])].join(BEFORE);
}

function isAFreshStart(and: readonly Deed[]): boolean {
	return (["count from zero", "count a second try", "take up a new word"] as const).some((deed) => and.includes(deed));
}

/** Kept through a review, or its target could move on for ever. "Couldn't" ends with "ready": it may fall behind. */
function broughtUpAfter(and: readonly Deed[], event: Event, about: Case): string | null {
	if (and.includes("bring it up to date")) return pullOf(about).head;
	const wasRepaired = and.includes("count a round") || and.includes("take the wish as done");
	const again = isAFreshStart(and) || isAnAnswer(event) || (about.item.state === "ready" && !about.item.broughtUpFrom);
	return wasRepaired || again ? null : about.item.broughtUpFrom;
}

/** With these the factory's own look adds what it found to work that isn't on GitHub yet. */
const FOUND_BY_ITSELF: readonly Event[] = ["a text must not go onto GitHub", "it can never be sent"];

/**
 * Of a pull request: the default branch as its last repair began, if that was for nothing but a conflict. Of what isn't on
 * GitHub yet: its own commit, from its clash until something else is found in it.
 */
function conflictAfter(to: State, and: readonly Deed[], event: Event, about: Case): string | null {
	const { conflictAt, unsent } = about.item;
	// What was found here before and is still open stands beside the clash.
	if (event === "it conflicts with what goes before it")
		return unsent?.found.filter(({ answer }) => answer === null).length === 1 ? unsent.commit : null;
	const isMarked = isMarkedAsAClash(about.item);
	// Only a mark goes by what is found: a pull request still knows where the default branch was.
	if (isMarked && (and.includes("keep the review here") || FOUND_BY_ITSELF.includes(event))) return null;
	if (to === "fixing") return conflictToRepair(about);
	// Trying it again, also after a yes, changes nothing about what its commit clashes with.
	return isAFreshStart(and) && !isMarked ? null : conflictAt;
}

/** As a repair begins; `null`: it is for more than a conflict. */
function conflictToRepair(about: Case): string | null {
	if (!onlyItsConflictIsToRepair(about)) return null;
	return isMarkedAsAClash(about.item) ? about.item.conflictAt : about.mainNow;
}

function conflictRepairsAfter(to: State, and: readonly Deed[], event: Event, about: Case): number {
	const { conflictRepairs } = about.item;
	if (isAnAnswer(event)) return 0;
	if (and.includes("count a second try")) return Math.min(conflictRepairs, MOST_CONFLICT_REPAIRS - 1);
	return conflictRepairs + (to === "fixing" && onlyItsConflictIsToRepair(about) ? 1 : 0);
}

/** A second try is one agent more, and one round: not all of them once again. */
export function triesAfter(and: readonly Deed[], { item, settings }: Case): number {
	if (and.includes("count a second try")) return Math.max(0, settings.tries - 1);
	// Whether that brought anything shows once its commit is made.
	if (and.includes("make the one commit")) return item.tries;
	// A review that is posted passed or has a repair ahead: what failed before says nothing about that.
	const isNew = (["count from zero", "count a round", "post the review", "keep the review here"] as const).some(
		(deed) => and.includes(deed),
	);
	if (isNew) return 0;
	return item.tries + (and.includes("count a try") ? 1 : 0);
}

export function roundsAfter(taken: Omit<Taken, "said">, about: Case): Pick<Item, "rounds" | "repairs" | "newestWord"> {
	const { rounds, repairs, conflictAt, sentBack } = about.item;
	const { and, event } = taken;
	const newestWord = newestWordAfter(taken.to, about);
	const isSetBack = isAnAnswer(event) || (about.isFirst && and.includes("count a second try"));
	// Each that starts, whatever comes of it: one that brings nothing costs an agent, too. Mere conflicts have their own limit.
	const isStarted = taken.to === "fixing" && !onlyItsConflictIsToRepair(about);
	// What a person sent it back for is none. Whether a repair for nothing but a conflict was one shows when the next begins.
	const more = and.includes("count a round") && conflictAt === null && sentBack !== "given" ? 1 : 0;
	return {
		rounds: inARow({ ...taken, hasNewWord: newestWord !== about.item.newestWord }, about) ?? rounds + more,
		// Only what is done in Pi sets it back: whoever writes or pushes on GitHub may be an agent.
		repairs: (isSetBack ? 0 : repairs) + (isStarted ? 1 : 0),
		newestWord,
	};
}

/** `null`: as many as there were. */
function inARow(
	{ to, and, event, hasNewWord }: Omit<Taken, "said"> & { readonly hasNewWord: boolean },
	about: Case,
): number | null {
	const { state, rounds } = about.item;
	if (and.includes("count from zero") || hasNewWord) return 0;
	if (and.includes("count a second try") || and.includes("go on after others repaired it"))
		return Math.min(rounds, MOST_ROUNDS - 1);
	if (to === "fixing") return roundsSoFar(about);
	// Only what is posted has passed: until then GitHub may still refuse it.
	return state === "ready" && !isARefusal(event) ? 0 : null;
}

/** Once a repair begins that is handed it, or once it brought back what lay aside. */
function newestWordAfter(to: State, { item, thing }: Case): string {
	const isBack = to === "findings" && (item.state === "aside" || item.state === "stuck");
	const isTaken = (to === "fixing" || isBack) && thing !== null && isPull(thing);
	return isTaken && aWordIsNew(item, thing) ? newestWordOf(thing) : item.newestWord;
}

/** Why it can't go on stays its note, also while a card asks about it. */
export function noteAfter(row: Row, before: Case, moved: Case, said: string): string {
	return withoutTheWord(whatItWaitsFor(row, before, moved, said));
}

function whatItWaitsFor({ to }: Row, before: Case, moved: Case, said: string): string {
	if (to === "aside") return whatAsideWaitsFor(moved.item, itsRepairsAreOver(moved));
	if (to === "declined" && before.item.state === "proposed") return whyStuck(before, said);
	if (to !== "stuck") return noteOf(moved);
	return before.item.state === "aside" ? (before.item.whyAside ?? "") : whyStuck(before, said);
}

/** What could not be posted has passed nothing: it is reviewed again. */
export function passedHeadAfter(event: Event, about: Case): string | null {
	if (isARefusal(event)) return about.item.state === "found" ? null : about.item.passedHead;
	return itPassedOnceAndIsLookedAtTwice(about) ? about.item.head : about.item.passedHead;
}

/** What is known of its newest repair, and of a red check as GitHub was asked to merge into it. */
export function repairAfter(to: State, and: readonly Deed[], about: Case): Pick<Item, "repairedHead" | "redAtRepair"> {
	const { state, head, repairedHead, redAtRepair } = about.item;
	if (to === "fixing") return { repairedHead: head, redAtRepair: pullOf(about).checks === "red" };
	// A repair that brought nothing is tried again, so its commit isn't done with.
	const isElsewhere = and.includes("go on after others repaired it");
	const isUndone = isAFreshStart(and) || isElsewhere || (state === "fixing" && to === "findings");
	const isAsked = and.includes("bring it up to date");
	// A review ends the wait for the checks of a commit. Another merge before they turned green doesn't.
	const isKept = isAsked ? Boolean(about.item.broughtUpFrom) && pullOf(about).checks !== "green" : to !== "reviewing";
	const isRed = (redAtRepair && isKept) || (isAsked && pullOf(about).checks === "red");
	return { repairedHead: isUndone ? null : repairedHead, redAtRepair: isRed };
}

/** It is said of one commit: what starts afresh or is over knows nothing of it. */
export function setupFailsAfter(to: State, { item, run }: Case): string | null {
	if (to === "found" || DONE.includes(to)) return null;
	return run?.setupFails ?? item.setupFails;
}

/** Whoever answers yes to an old text sees the new one at once. A no frees nobody to ask again the same day. */
export function askedAtAfter(to: State, event: Event, { askedAt }: Item, now: string): string | null {
	if (to === "asked") return now;
	return event === "a person says yes" ? null : askedAt;
}

/** A yes to an update holds for what our own repair made of it: its text, with the versions, is as it was shown. */
function wasRepairedAsAllowed({ state, shown, head }: Item, thing: Issue | Pull | null): thing is Pull {
	const isARepair = state === "fixing" && thing !== null && isPull(thing) && head !== null;
	return isARepair && shown === fingerprintOf({ ...thing, head });
}

/** A no and a changed text forget what was shown: only a yes lets it through later. */
export function shownAfter(to: State, event: Event, item: Item, thing: Issue | Pull | null): string | null {
	if (to === "asked" && thing !== null) return fingerprintOf(thing);
	if (event === "the session ended" && wasRepairedAsAllowed(item, thing)) return fingerprintOf(thing);
	return item.state === "asked" && event !== "a person says yes" ? null : item.shown;
}

/** What of it isn't on GitHub yet: nothing is kept of what is over, of a no, or of what somebody else pushed over. */
export function unsentAfter(to: State, and: readonly Deed[], about: Case): Item["unsent"] {
	const { unsent } = about.item;
	if (unsent === null || DONE.includes(to) || to === "declined" || and.includes("forget what isn't on GitHub"))
		return null;
	const task = TASKS[to];
	const verdict = and.includes("keep the review here") ? verdictOf(about) : null;
	return {
		...unsent,
		// Only while its card asks: what is repaired or read anew may ask no more.
		asks: to === "stuck" ? unsent.asks : null,
		...(and.includes("let this commit go") ? { allowed: unsent.commit } : {}),
		// Whatever changes from here on, nobody has read.
		...(task !== undefined && judges(task) ? { read: sumOf(about.item, unsent) } : {}),
		...(verdict === null ? {} : { found: foundIn(verdict) }),
	};
}

/**
 * `item` as it was before its agent was asked for, who never began: it is asked for anew by the same rules, and counts once.
 * A repair for nothing but a conflict noted where the default branch stood, and is counted by itself.
 */
export function asBeforeItsStart(item: Item): Item {
	const note = "It waits for an agent in the factory's new place.";
	if (item.state !== "fixing") return { ...item, state: "found", note };
	const { repairs, conflictRepairs, conflictAt, sentBack } = item;
	return {
		...item,
		state: "findings",
		note,
		...(conflictAt === null ? { repairs: repairs - 1 } : { conflictRepairs: conflictRepairs - 1, conflictAt: null }),
		sentBack: sentBack === "given" ? "waiting" : sentBack,
		repairedHead: null,
		redAtRepair: false,
	};
}
