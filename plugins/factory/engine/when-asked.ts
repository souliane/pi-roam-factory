// When a person is asked: not at once. Half of what goes away by itself has gone after twenty minutes, since a new commit
// came, or main moved on, and nobody had to read it.

import { type Card, DONE, type Item, type State } from "./shapes.ts";
import { HOUR, MINUTE } from "./time.ts";

const WAITS_FOR = 20 * MINUTE;
/** What was to be asked about before and taken back counts from then on, or a busy branch would put it off for ever. */
const COUNTS_FOR = 2 * HOUR;

type Asked = {
	readonly card: Card;
	/** `undefined`: it is about a whole repository. */
	readonly item: Item | undefined;
	/** All work of its repository. */
	readonly items: readonly Item[];
	/** The steps it took. */
	readonly steps: readonly { readonly to: State; readonly at: number }[];
	/** When its question was put. */
	readonly since: number;
};

/** From when on its card may be shown, in milliseconds. */
export function askedFrom({ card, item, items, steps, since }: Asked): number {
	if (card === "outsider" || (item !== undefined && isUrgent(item, items))) return since;
	const before = steps.filter(({ to, at }) => to === item?.state && at >= since - COUNTS_FOR).map(({ at }) => at);
	return Math.min(since, ...before) + WAITS_FOR;
}

/** Nothing is merged until a red default branch is repaired, and a weakness is told at once. */
function isUrgent({ kind, branch, secret, told }: Item, items: readonly Item[]): boolean {
	const repairsMain = (other: Item) => other.kind === "main" && !DONE.includes(other.state) && other.branch === branch;
	return kind === "main" || secret !== null || told !== null || (branch !== null && items.some(repairsMain));
}
