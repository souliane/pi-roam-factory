// The two ways a piece of work goes, as the page "How it works" lays them out. What can happen at a step is the engine's
// table (`flow.generated.ts`) and only that; here is the order in which a reader meets the steps.

import type { WorkItem, WorkState } from "./contract.ts";
import { type FlowRow, pull, work } from "./engine/flow.generated.ts";
import { STATES } from "./engine/shapes.ts";

export const WAYS = ["work", "pull"] as const;

/** An issue or a ticket (`work`), or a pull request. */
export type Way = (typeof WAYS)[number];

const TABLES: Readonly<Record<Way, readonly FlowRow[]>> = { work, pull };

/** The steps when nothing is in the way, in their order. */
const STRAIGHT: Readonly<Record<Way, readonly WorkState[]>> = {
	work: ["found", "building", "proposed"],
	pull: ["found", "reviewing", "second-look", "ready", "asked-to-merge", "merging", "merged"],
};

const ENDS: readonly WorkState[] = ["merged", "declined", "closed"];

export type Steps = {
	readonly straight: readonly WorkState[];
	/** Where something is in the way. */
	readonly aside: readonly WorkState[];
	/** The other ends. */
	readonly ends: readonly WorkState[];
};

/** Every step of `way` that the table knows, each once. */
export function stepsOf(way: Way): Steps {
	const known = new Set(TABLES[way].flatMap(({ from, to }) => [...from, to]));
	const straight = STRAIGHT[way];
	const others = STATES.filter((state) => known.has(state) && !straight.includes(state));
	return {
		straight,
		aside: others.filter((state) => !ENDS.includes(state)),
		ends: others.filter((state) => ENDS.includes(state)),
	};
}

/** What can happen at `state`, the first that fits being taken. */
export function rowsAt(way: Way, state: WorkState): readonly FlowRow[] {
	return TABLES[way].filter(({ from }) => from.includes(state));
}

/** The way of a piece of work. */
export function wayOf({ kind }: Pick<WorkItem, "kind">): Way {
	return kind === "pull" ? "pull" : "work";
}
