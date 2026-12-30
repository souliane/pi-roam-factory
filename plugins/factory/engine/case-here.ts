// The questions about work that isn't on GitHub yet. Whatever the factory builds is read here first, by an agent that wrote
// none of it. In a public repository so is each repair: what was pushed once stays public, also when it is taken back. In a
// private one a pull request that is open goes on there, and one of the factory's is on its way at a time, beside one in
// repair: each merge sets the others back, and each has to be checked anew.

import { type Case, pullTextOf, theReviewPassed, triesAreLeft } from "./case.ts";
import { itIsTimeToTryAgain } from "./case-repairs.ts";
import { sumOf } from "./here.ts";
import { isRepairOfMain } from "./red-main.ts";
import type { Item } from "./shapes.ts";
import { isPull, needsWork } from "./things.ts";

/** The one place that says for which repositories this holds. */
export function isPublishedHere({ isPublic, thing }: Pick<Case, "isPublic" | "thing">): boolean {
	if (thing === null) return false;
	// All merges wait for the repair of a red default branch, and GitHub's checks are what it is about: there they run at once.
	return isPull(thing) ? isPublic && thing.ours : isPublic || !isRepairOfMain(thing.key);
}

export function itsWorkIsReadHereFirst(about: Case): boolean {
	return isPublishedHere(about) && pullTextOf(about) !== null;
}

/** Also one that only answers: the answers go to GitHub, too. */
export function itsRepairIsReadHereFirst(about: Case): boolean {
	const { run, item } = about;
	// What isn't on GitHub yet looks like its pull request already.
	const isHere = item.unsent !== null || isPublishedHere(about);
	return isHere && run?.task === "ship" && run.ended === "finished" && run.report !== null;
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

/** Its commit, its title and its text, to the letter. */
export function itIsExactlyWhatWasRead({ item }: Case): boolean {
	return item.unsent !== null && item.unsent.read === sumOf(item, item.unsent);
}

/** In a private repository it waits for its turn (`send-line.ts`). */
export function itIsNewAndPassedAndEverybodyCanReadIt(about: Case): boolean {
	return itIsNewAndTheReviewPassed(about) && about.isPublic;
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
	return readHere.length > 0;
}

/** What the reviews here left, for the pull request that came of it: else a weaker check would be merged without a word. */
export function whatItsReviewLeft(
	read: readonly Item[],
): Partial<
	Pick<Item, "weakened" | "visible" | "sensitive" | "asks" | "passedHead" | "told" | "forPerson" | "taught" | "rule">
> {
	const [item, another] = read;
	if (item === undefined) return {};
	// Only what leaves nothing to a person goes out with others (`line.ts`).
	if (another !== undefined)
		return {
			visible: read.flatMap(({ visible }) => visible),
			sensitive: read.flatMap(({ sensitive }) => sensitive),
			asks: [...new Set(read.flatMap(({ asks }) => asks))],
			taught: read.flatMap(({ taught }) => taught),
		};
	const { weakened, visible, sensitive, asks, passedHead, told, forPerson, taught, rule } = item;
	return { weakened, visible, sensitive, asks, passedHead, told, forPerson, taught, rule };
}
