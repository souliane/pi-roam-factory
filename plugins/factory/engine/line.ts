// The line of finished work: in a private repository one pull request of the factory's is on its way at a time, beside one
// in repair, and what is finished meanwhile goes out together. In any repository nothing new is begun while much of it waits.

import { onlyAPersonHelpsIt, waitsToBeLetIn } from "./hindrances.ts";
import { keyOf } from "./identity.ts";
import { newItem } from "./item.ts";
import type { Piece } from "./landing.ts";
import { isRed } from "./red-main.ts";
import { EVERY_MERGE } from "./sensitive.ts";
import type { Item, Seen, Settings, State, TickInput } from "./shapes.ts";
import { BRANCH_PREFIX, type Pull } from "./things.ts";
import { HOUR, MINUTE } from "./time.ts";

/** So many pieces of work go out together: a red check has to be looked for in all of them. */
const MOST_TOGETHER = 5;
/** Whatever hasn't got any further for so long holds nobody up, unless a person has to let it in. */
const STANDS_AFTER = 6 * HOUR;
/** GitHub shows a new pull request a moment late. */
const SHOWN_WITHIN = 10 * MINUTE;

const MOVES: readonly State[] = ["found", "reviewing", "second-look", "findings", "fixing", "ready", "merging"];
const isInRepair = (i: Item) => i.state === "fixing" || (i.state === "findings" && i.broughtUpFrom !== i.head);
export const isAMergeOfOurs = ({ state, branch }: Item) => state === "merged" && branch?.startsWith(BRANCH_PREFIX);

export const isInLine = ({ openedByFactory, base }: Pull, { defaultBranch }: Seen["repository"]) =>
	openedByFactory && base === defaultBranch;
export const isEachAsked = ({ merge }: Settings, { asks }: Item) => merge === "ask" || asks.includes(EVERY_MERGE);

type Known = {
	readonly given: Pick<TickInput, "now" | "onHold" | "first" | "asking" | "loopsOn" | "settings" | "items">;
	readonly seen: Pick<Seen, "pulls" | "repository">;
	readonly items: ReadonlyMap<string, Item>;
};

/**
 * What of the factory's is on its way to a merge, `all` of it, and what `holding` back finished work. What a person only has
 * to let in holds however long; what waits for them otherwise doesn't, nor the only one an agent has or gets for a repair.
 */
export function onTheirWay({ given, seen: { pulls, repository }, items }: Known) {
	// On hold, or its agent asked a person something: nobody knows how long that takes.
	const waits = new Set([...given.onHold, ...(given.asking ?? [])]);
	const isYoung = ({ since }: Item, ms: number) => Date.parse(given.now) - Date.parse(since) < ms;
	const isAtTheDoor = (pull: Pull, item: Item) => {
		const isAsked = item.state === "asked-to-merge" && isEachAsked(given.settings, item);
		return (isAsked || MOVES.includes(item.state)) && waitsToBeLetIn(pull, isAsked);
	};
	const isMoving = (pull: Pull, item: Item) =>
		MOVES.includes(item.state) &&
		isYoung(item, STANDS_AFTER) &&
		!onlyAPersonHelpsIt(pull, item.state === "ready") &&
		// Switched off, nobody reviews it.
		(item.state !== "found" || given.loopsOn.includes("review"));
	const own = pulls.filter((pull) => isInLine(pull, repository));
	const open = own
		.filter(({ ours }) => ours)
		.map((pull) => {
			const key = `${repository.name}#${pull.number}`;
			return { pull, item: items.get(key) ?? newItem(key, pull, given.now) };
		})
		.filter(({ item }) => !waits.has(item.key));
	const [one, two] = open.filter(({ item }) => isInRepair(item));
	const moving = open.filter(({ pull, item }) => isAtTheDoor(pull, item) || isMoving(pull, item));
	const isShown = ({ branch }: Item) => own.some((pull) => pull.branch === branch);
	const sent = [...items.values()].filter(
		(item) => item.state === "proposed" && !isShown(item) && isYoung(item, SHOWN_WITHIN),
	);
	const all = [...moving.map(({ item }) => item), ...sent];
	const isHeld = two || isRed(given.items, repository);
	return { all, holding: all.filter((item) => isHeld || item !== one?.item || isAtTheDoor(one.pull, item)) };
}

/** What was read here and passed, in the order in which it did. */
export function finishedIn(items: Iterable<Item>, onHold: readonly string[]): readonly Item[] {
	return [...items]
		.filter(({ key, state, unsent }) => state === "ready" && unsent !== null && !onHold.includes(key))
		.toSorted((a, b) => Date.parse(a.since) - Date.parse(b.since) || a.key.localeCompare(b.key));
}

/** How many finished pieces wait. In a public repository each goes out by itself, and waits there as the card “Merge?”. */
function waitingToGoIn(
	items: readonly Item[],
	onHold: readonly string[],
	{ pulls, repository }: Known["seen"],
): number {
	const open = new Set(repository.isPublic ? pulls.map((pull) => keyOf(pull, repository.name)) : []);
	const cards = items.filter(({ key, state }) => state === "asked-to-merge" && open.has(key) && !onHold.includes(key));
	return finishedIn(items, onHold).length + cards.length;
}

/**
 * Why `item` isn't begun: a pull request's worth of finished work waits, and the more there is, the more of it clashes when
 * it goes in. Empty: that doesn't hold it up. What a person wants first and the repair of a red default branch go past it.
 */
export function whyNotBegun(item: Item, others: readonly Item[], { given, seen }: Omit<Known, "items">): string {
	const isNewWork = (item.kind === "issue" || item.kind === "ticket") && item.state === "found";
	if (!isNewWork || given.first.includes(item.key)) return "";
	const waiting = waitingToGoIn(others, given.onHold, seen);
	if (waiting < MOST_TOGETHER) return "";
	return `Waits until some of what is finished is merged: ${waiting} wait, a pull request full.`;
}

/** What goes out next, in one pull request. */
export function nextOf(line: readonly Item[]): readonly Item[] {
	const [front] = line;
	if (front === undefined) return [];
	return goesWithOthers(front) ? line.filter(goesWithOthers).slice(0, MOST_TOGETHER) : [front];
}

/**
 * Its agent pushed some of it by itself. Its one commit goes on from there and holds the rest alone, so it can't be set onto
 * anything: it goes out on its own branch, just as it is.
 */
export function isPartlyThere({ unsent }: Item): boolean {
	return unsent !== null && unsent.before !== null;
}

/** What can be set onto others, if this can. */
export function pieceOf(item: Item): readonly Piece[] {
	const { key, branch, unsent } = item;
	const commit = unsent?.commit ?? null;
	return commit === null || branch === null || isPartlyThere(item) ? [] : [{ key, branch, commit }];
}

/** One a person has to look at would hold up the others, unless each is asked about. A ticket's text is its agents' alone. */
function goesWithOthers(item: Item): boolean {
	const { number, weakened, asks, told, forPerson, rule, sentBack } = item;
	const isAsked =
		weakened.length > 0 || rule !== null || sentBack !== null || asks.some((each) => each !== EVERY_MERGE);
	return !isPartlyThere(item) && number !== null && !isAsked && told === null && forPerson === null;
}
