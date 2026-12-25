// The questions about work that isn't on GitHub yet. In a public repository all of the factory's own is read here first,
// by an agent that wrote none of it: what was pushed once stays public, also when it is taken back.

import { type Case, pullTextOf, theReviewPassed, triesAreLeft } from "./case.ts";
import { itIsTimeToTryAgain } from "./case-repairs.ts";
import type { Item } from "./shapes.ts";
import { isPull, needsWork } from "./things.ts";

/** The one place that says for which repositories this holds. */
export function isPublishedHere({ isPublic, thing }: Pick<Case, "isPublic" | "thing">): boolean {
	return isPublic && thing !== null && (!isPull(thing) || thing.ours);
}

export function itsWorkIsReadHereFirst(about: Case): boolean {
	return isPublishedHere(about) && pullTextOf(about) !== null;
}

/** Also one that only answers: the answers go to GitHub, too. */
export function itsRepairIsReadHereFirst(about: Case): boolean {
	const { run } = about;
	return isPublishedHere(about) && run?.task === "ship" && run.ended === "finished" && run.report !== null;
}

function nothingCameOfIt({ item, thing }: Case): boolean {
	const { unsent } = item;
	if (unsent === null || unsent.commit === null) return true;
	const isAsBefore = unsent.commit === unsent.before || unsent.commit === item.repairedHead;
	return isAsBefore && thing !== null && isPull(thing) && needsWork(thing);
}

export function nothingWasCommittedAndTriesAreLeft(about: Case): boolean {
	return about.item.unsent?.commit === null && triesAreLeft(about);
}

export function itsRepairBroughtNothingAndTriesAreLeft(about: Case): boolean {
	return nothingCameOfIt(about) && triesAreLeft(about);
}

export function itBroughtNothing(about: Case): boolean {
	return nothingCameOfIt(about);
}

export function itIsNewAndTheReviewPassed(about: Case): boolean {
	return itIsNew(about) && theReviewPassed(about);
}

/** It could not be made, such as with git out of reach. What was handed in is kept, so no agent has to build it again. */
export function itsCommitIsStillToBeMade({ item }: Case): boolean {
	return item.unsent?.commit === null;
}

export function itsCommitIsStillToBeMadeAndItIsTime(about: Case): boolean {
	return itsCommitIsStillToBeMade(about) && itIsTimeToTryAgain(about);
}

/** It has no pull request yet. */
export function itIsNew({ item }: Case): boolean {
	return item.kind !== "pull";
}

/** Exactly this commit was read here before it was sent. */
export function itWasReadHere({ readHere }: Case): boolean {
	return readHere !== null;
}

/** What its review here left, for the pull request that came of it: else a weaker check would be merged without a word. */
export function whatItsReviewLeft(
	item: Item,
): Pick<Item, "weakened" | "visible" | "sensitive" | "passedHead" | "told" | "forPerson" | "taught" | "rule"> {
	const { weakened, visible, sensitive, passedHead, told, forPerson, taught, rule } = item;
	return { weakened, visible, sensitive, passedHead, told, forPerson, taught, rule };
}
