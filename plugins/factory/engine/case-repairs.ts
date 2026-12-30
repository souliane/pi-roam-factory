// How many repairs a pull request gets before it steps aside, when that is tried again, and what a person's word changes.

import {
	type Case,
	everythingIsRepairedOrAnswered,
	isWaitedFor,
	itIsOursAndNeedsWork,
	nothingIsLeftToRepair,
	pullOf,
} from "./case.ts";
import type { Item, State } from "./shapes.ts";
import { isPull, needsWork, newestWordOf, type Pull, waitsForAnAnswer } from "./things.ts";
import { HOUR } from "./time.ts";

/** How often work that stepped aside is tried again by itself, and how long it waits at most until then. */
const MOST_SECOND_TRIES = 3;
/** While the default branch is red nothing is merged, so a person hears of its repair sooner. */
const MOST_FOR_MAIN = 2;
const ASIDE_FOR = 6 * HOUR;

/** Only a person helps now, as far as trying goes. */
export function wasTriedOftenEnough({ kind, secondTries }: Pick<Item, "kind" | "secondTries">): boolean {
	return secondTries >= (kind === "main" ? MOST_FOR_MAIN : MOST_SECOND_TRIES);
}

/** What comes next is the last try: a fresh agent that is to go another way, at once, since a card would come now. */
export function onlyTheLastTryIsLeft({ kind, secondTries }: Pick<Item, "kind" | "secondTries">): boolean {
	return kind !== "main" && secondTries === MOST_SECOND_TRIES - 1;
}

/** An agent is at the last try, and nothing has come of it yet: whatever did sets `tries` back. */
export function isTheLastTry({ item, settings }: Pick<Case, "item" | "settings">): boolean {
	return item.kind !== "main" && wasTriedOftenEnough(item) && item.tries >= settings.tries - 1;
}

/** In a row, without a review that passed. */
export const MOST_ROUNDS = 5;
/**
 * In all, whatever passed or was written in between, until somebody answers a card or puts it first in Pi. On GitHub
 * nothing tells a person from an agent signed in as them, and two agents could answer each other for ever.
 */
export const MOST_REPAIRS = 6;
/** What others merge costs it no round, but a busy branch could cost an agent for ever. */
export const MOST_CONFLICT_REPAIRS = 10;

/** What a person sends it back for is repaired all the same, and up to the last repair what they write on a line. */
export function itIsOursAndHadAllItsRounds(about: Case): boolean {
	const { item } = about;
	const pull = pullOf(about);
	const hadAll = hadAllItsRepairs(about) || hadAllItsConflicts(about);
	return pull.ours && hadAll && !aWordIsNew(item, pull) && item.sentBack !== "waiting" && !isWaitedFor(about);
}

export function hadAllItsRepairs(about: Case): boolean {
	return roundsSoFar(about) >= MOST_ROUNDS || hadAllItsRepairsInAll(about);
}

/** A repair for nothing but a conflict has a limit of its own, so where that is all there is to do, these don't count. */
function hadAllItsRepairsInAll(about: Pick<Case, "item" | "thing" | "run">): boolean {
	return about.item.repairs >= MOST_REPAIRS && !onlyItsConflictIsToRepair(about);
}

export function hadAllItsConflicts(about: Case): boolean {
	return about.item.conflictRepairs >= MOST_CONFLICT_REPAIRS && onlyItsConflictIsToRepair(about);
}

/**
 * What others merge says nothing about the change, so a repair for nothing but a conflict is no round: only where the
 * same is to be repaired once more though the default branch stood still.
 */
export function roundsSoFar(about: Case): number {
	const { rounds, conflictAt } = about.item;
	return rounds + (conflictAt === about.mainNow && onlyItsConflictIsToRepair(about) ? 1 : 0);
}

export function onlyItsConflictIsToRepair(about: Pick<Case, "item" | "thing" | "run">): boolean {
	const pull = pullOf(about);
	const isMarked = isMarkedAsAClash(about.item);
	const isApart = isMarked || pull.mergeState === "conflict" || pull.mergeState === "behind";
	// All that is open in a marked one is the clash itself.
	const besides = { ...pull, mergeState: "clean" as const, threads: isMarked ? [] : pull.threads };
	return isApart && everythingIsRepairedOrAnswered({ ...about, thing: besides });
}

/** GitHub says nothing of what isn't there yet, so its own commit marks its clash. Two that are missing are not the same. */
export function isMarkedAsAClash({ conflictAt, unsent }: Pick<Item, "conflictAt" | "unsent">): boolean {
	return conflictAt !== null && conflictAt === unsent?.commit;
}

/** No repair was handed it yet, and there may be one. */
export function aWordIsNew({ repairs, newestWord }: Item, pull: Pull): boolean {
	return repairs < MOST_REPAIRS && newestWordOf(pull) > newestWord;
}

/** It lies aside, or a card asks about that, and now a person says on a line what is to be done. */
export function itIsOursAndAPersonWroteOnIt(about: Case): boolean {
	const { item, isOnHold } = about;
	const pull = pullOf(about);
	// Any other card stands for something that only its answer ends, such as a session that a person stopped.
	const isAside = item.state === "aside" || item.alsoAsked !== null;
	const isHeldBack = isOnHold || item.secret !== null || item.told !== null || item.setupFails !== null;
	return pull.ours && isAside && !isHeldBack && aWordIsNew(item, pull);
}

/**
 * Somebody answered, closed or repaired what was left, or its check was run again: it is reviewed at once. Only once for
 * each commit, so that a check that turns to and fro can't cost a review each time.
 */
export function othersRepairedWhatItLacked(about: Case): boolean {
	const { item, isOnHold } = about;
	// What isn't on GitHub yet has no checks, and may not even have been read.
	if (item.kind !== "pull") return false;
	const isLeft = item.lacksRepair && !isOnHold && item.resumedAt !== item.head;
	const { ours, checks } = pullOf(about);
	return ours && isLeft && (checks === "green" || checks === "none") && nothingIsLeftToRepair(about);
}

/** Not where GitHub refused something, a secret was found or its setup fails: that is no repair's to solve. */
export function lacksRepairAfter(to: State, isRefused: boolean, about: Case): boolean {
	const { state, lacksRepair, secret, setupFails } = about.item;
	if (to === "stuck" && state === "aside") return lacksRepair;
	if (to !== "aside" || isRefused || secret !== null || setupFails !== null) return false;
	return state === "findings" || (state === "fixing" && onlyItsChecksTurnedRedMeanwhile(about));
}

/** Nothing but a person's answer brings it on: no repair is left, or the last ones left a person's word without an answer. */
export function itsRepairsAreOver(about: Pick<Case, "item" | "thing" | "run">): boolean {
	const { item, thing: pull } = about;
	if (pull === null || !isPull(pull)) return false;
	const isUnanswered = item.rounds >= MOST_ROUNDS && newestWordOf(pull) !== "" && !aWordIsNew(item, pull);
	return pull.ours && needsWork(pull) && (hadAllItsRepairsInAll(about) || isUnanswered);
}

/** Its repair brought no new commit, only answers, and something is to be repaired again that isn't new. */
export function itIsOursAndWasSentBackAtTheSameCommit(about: Case): boolean {
	const { head, repairedHead, sentBack } = about.item;
	const pull = pullOf(about);
	const isAtTheSame = repairedHead !== null && repairedHead === head && sentBack !== "waiting";
	// The last repair had answered all there was, so an open word of a person came since, and so did a conflict.
	const isNew = pull.threads.some(waitsForAnAnswer) || onlyItsConflictIsToRepair(about);
	return pull.ours && isAtTheSame && !isNew && !isWaitedFor(about);
}

/** All else that its repair was given is answered or repaired: what is left is a check it didn't get. */
export function onlyItsChecksTurnedRedMeanwhile(about: Case): boolean {
	const pull = pullOf(about);
	const besides = { ...about, thing: { ...pull, checks: "green" as const } };
	return !about.item.redAtRepair && pull.checks === "red" && everythingIsRepairedOrAnswered(besides);
}

/** The default branch moved on, which may be all it needed, or it waited long enough, or a person wants it first. */
export function itIsTimeToTryAgain(about: Case): boolean {
	const { item, now, mainNow, isOnHold, isFirst } = about;
	const { secondTries, asideAt, since } = item;
	if (isOnHold || wasTriedOftenEnough(item)) return false;
	if (isFirst) return true;
	if (aPersonIsAskedAtOnce(about)) return false;
	if (onlyTheLastTryIsLeft(item)) return true;
	const hasMainMoved = secondTries === 0 && asideAt !== mainNow;
	// While the default branch is red nothing is merged, so for its repair there is nothing to wait for.
	return item.kind === "main" || hasMainMoved || Date.parse(now) - Date.parse(since) >= ASIDE_FOR;
}

export function itIsTimeToTryAgainAndItNeedsWork(about: Case): boolean {
	return itIsTimeToTryAgain(about) && itIsOursAndNeedsWork(about);
}

export function itWasTriedAgainOftenEnoughAndACardMayCome(about: Case): boolean {
	const { item, isOnHold, mayAskAboutAside } = about;
	const wasTried = aPersonIsAskedAtOnce(about) || wasTriedOftenEnough(item);
	return wasTried && !isOnHold && mayAskAboutAside;
}

/** All others wait for it, or it has no repair left. */
function aPersonIsAskedAtOnce(about: Case): boolean {
	return about.mendsMain || itsRepairsAreOver(about);
}
