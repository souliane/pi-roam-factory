// The line of finished work: in a private repository one pull request of the factory's is open at a time, and what is
// finished meanwhile goes out together in the next one.

import { onlyAPersonHelpsIt } from "./hindrances.ts";
import { newItem } from "./item.ts";
import type { Item, State, TickInput } from "./shapes.ts";
import type { Pull, Repository } from "./things.ts";
import { HOUR, MINUTE } from "./time.ts";

/** So many pieces of work go out together: a red check has to be looked for in all of them. */
const MOST_TOGETHER = 5;
/** Whatever hasn't got any further for so long holds nobody up, whyever that is. */
const STANDS_AFTER = 6 * HOUR;
/** GitHub shows a new pull request a moment late. */
const SHOWN_WITHIN = 10 * MINUTE;

const MOVES: readonly State[] = ["found", "reviewing", "second-look", "findings", "fixing", "ready", "merging"];

type Known = {
	readonly given: Pick<TickInput, "now" | "onHold" | "asking" | "loopsOn">;
	readonly pulls: readonly Pull[];
	readonly repository: Repository;
	readonly items: ReadonlyMap<string, Item>;
};

/** What of the factory's is on its way to a merge. One that waits for a person holds nobody up. */
export function onTheirWay({ given, pulls, repository, items }: Known): readonly Item[] {
	// On hold, or its agent asked a person something: nobody knows how long that takes.
	const waits = new Set([...given.onHold, ...(given.asking ?? [])]);
	const isYoung = ({ since }: Item, ms: number) => Date.parse(given.now) - Date.parse(since) < ms;
	const own = pulls.filter(({ openedByFactory, base }) => openedByFactory && base === repository.defaultBranch);
	const open = own
		.filter(({ ours }) => ours)
		.map((pull) => {
			const key = `${repository.name}#${pull.number}`;
			return { pull, item: items.get(key) ?? newItem(key, pull, given.now) };
		})
		.filter(({ pull, item }) => !onlyAPersonHelpsIt(pull, item.state === "ready"))
		.map(({ item }) => item)
		// Switched off, nobody reviews it.
		.filter(({ state }) => state !== "found" || given.loopsOn.includes("review"))
		.filter((item) => MOVES.includes(item.state) && !waits.has(item.key) && isYoung(item, STANDS_AFTER));
	const isShown = ({ branch }: Item) => own.some((pull) => pull.branch === branch);
	const sent = [...items.values()].filter(
		(item) => item.state === "proposed" && !isShown(item) && isYoung(item, SHOWN_WITHIN),
	);
	return [...open, ...sent];
}

/** What was read here and passed, in the order in which it did. */
export function finishedIn(items: Iterable<Item>, onHold: readonly string[]): readonly Item[] {
	return [...items]
		.filter(({ key, state, unsent }) => state === "ready" && unsent !== null && !onHold.includes(key))
		.toSorted((a, b) => Date.parse(a.since) - Date.parse(b.since) || a.key.localeCompare(b.key));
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

/** One that a person may have to look at would hold up all the others, and a ticket's text is for its own agents alone. */
function goesWithOthers(item: Item): boolean {
	const { number, weakened, told, forPerson, rule, sentBack } = item;
	const asks = weakened.length > 0 || rule !== null || sentBack !== null;
	return !isPartlyThere(item) && number !== null && !asks && told === null && forPerson === null;
}
