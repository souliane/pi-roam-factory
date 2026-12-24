// What a step leaves on a piece of work: what is known of its commit, of its repairs, and of being tried again.

import {
	type Case,
	itPassedOnceAndIsSensitive,
	MOST_CONFLICT_REPAIRS,
	MOST_ROUNDS,
	MOST_SECOND_TRIES,
	onlyItsConflictIsToRepair,
	pullOf,
	roundsSoFar,
	verdictOf,
} from "./case.ts";
import { type Deed, type Event, isARefusal, type Row, TASKS } from "./flow.ts";
import { foundIn, sumOf } from "./here.ts";
import { withoutTheWord } from "./privacy.ts";
import { isAnAnswer } from "./row.ts";
import { DONE, type Item, judges, type State } from "./shapes.ts";
import { fingerprintOf, type Issue, isPull, type Pull } from "./things.ts";
import { noteOf, whatAsideWaitsFor, whyStuck } from "./words.ts";

/** What is left gets the next card. */
const MOST_ON_A_CARD = 10;

type Taken = { readonly to: State; readonly and: readonly Deed[]; readonly event: Event; readonly said: string };

type Left = Pick<
	Item,
	"conflictRepairs" | "whyAside" | "secondTries" | "asideAt" | "conflictAt" | "broughtUpFrom" | "alsoAsked"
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
 * default branch has a card of its own, which waits for no other: nothing is merged until then.
 */
export function asideBeside({ key, kind }: Item, items: readonly Item[]): Pick<Case, "alsoAside" | "mayAskAboutAside"> {
	if (kind === "main") return { alsoAside: [], mayAskAboutAside: true };
	const others = items.filter((each) => each.key !== key && each.kind !== "main");
	const tried = others.filter(({ secondTries }) => secondTries >= MOST_SECOND_TRIES);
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
		whyAside: to === "aside" ? withoutTheWord(whyStuck(about, said)) : item.whyAside,
		// Over its whole life, or since a person had a say: else it would be tried for ever.
		secondTries: isAnAnswer(event) ? 0 : again,
		asideAt: to === "aside" ? mainNow : null,
		conflictAt: conflictAfter(to, and, about),
		conflictRepairs: conflictRepairsAfter(to, and, event, about),
		broughtUpFrom: broughtUpAfter(and, event, about),
		alsoAsked: isAskedAbout ? alsoAside.map(({ key }) => key) : null,
	};
}

function isAFreshStart(and: readonly Deed[]): boolean {
	return and.includes("count from zero") || and.includes("count a second try");
}

/** Not after a review: that begins while the checks still run, and would let its target move on for ever. */
function broughtUpAfter(and: readonly Deed[], event: Event, about: Case): string | null {
	if (and.includes("bring it up to date")) return pullOf(about).head;
	const wasRepaired = and.includes("count a round") || and.includes("take the wish as done");
	const isFresh = isAFreshStart(and) || isAnAnswer(event);
	return wasRepaired || isFresh ? null : about.item.broughtUpFrom;
}

function conflictAfter(to: State, and: readonly Deed[], about: Case): string | null {
	if (to === "fixing") return onlyItsConflictIsToRepair(about) ? about.mainNow : null;
	return isAFreshStart(and) ? null : about.item.conflictAt;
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

export function roundsAfter(to: State, and: readonly Deed[], about: Case): number {
	const { rounds, conflictAt } = about.item;
	if (and.includes("count from zero")) return 0;
	if (and.includes("count a second try")) return Math.min(rounds, MOST_ROUNDS - 1);
	if (to === "fixing") return roundsSoFar(about);
	// What a person sent it back for is none. Whether a repair for nothing but a conflict was one shows when the next begins.
	return rounds + (and.includes("count a round") && conflictAt === null && about.item.sentBack !== "given" ? 1 : 0);
}

/** Why it can't go on stays its note, also while a card asks about it. */
export function noteAfter(row: Row, before: Case, moved: Case, said: string): string {
	return withoutTheWord(whatItWaitsFor(row, before, moved, said));
}

function whatItWaitsFor({ to }: Row, before: Case, moved: Case, said: string): string {
	if (to === "aside") return whatAsideWaitsFor(moved.item);
	if (to === "declined" && before.item.state === "proposed") return whyStuck(before, said);
	if (to !== "stuck") return noteOf(moved);
	return before.item.state === "aside" ? (before.item.whyAside ?? "") : whyStuck(before, said);
}

/** What could not be posted has passed nothing: it is reviewed again. */
export function passedHeadAfter(event: Event, about: Case): string | null {
	if (isARefusal(event)) return about.item.state === "found" ? null : about.item.passedHead;
	return itPassedOnceAndIsSensitive(about) ? about.item.head : about.item.passedHead;
}

/** What is known of its newest repair. */
export function repairAfter(to: State, and: readonly Deed[], about: Case): Pick<Item, "repairedHead" | "redAtRepair"> {
	const { state, head, repairedHead, redAtRepair } = about.item;
	if (to === "fixing") return { repairedHead: head, redAtRepair: pullOf(about).checks === "red" };
	// A repair that brought nothing is tried again, so its commit isn't done with.
	const isUndone = isAFreshStart(and) || (state === "fixing" && to === "findings");
	return { repairedHead: isUndone ? null : repairedHead, redAtRepair };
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
