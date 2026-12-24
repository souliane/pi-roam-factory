// The ways a piece of work goes, as the page "How it works" lays them out. What can happen at a step is the engine's
// table (`flow.generated.ts`) and only that; here is the order in which a reader meets the steps.

import type { WorkItem, WorkState } from "./contract.ts";
import { type FlowRow, here, pull, work } from "./engine/flow.generated.ts";
import { STATES } from "./engine/shapes.ts";

export const WAYS = ["work", "here", "pull"] as const;

/** An issue or a ticket (`work`), what of a public repository isn't on GitHub yet (`here`), or a pull request. */
export type Way = (typeof WAYS)[number];

const TABLES: Readonly<Record<Way, readonly FlowRow[]>> = { work, here, pull };

/** The steps when nothing is in the way, in their order. */
const STRAIGHT: Readonly<Record<Way, readonly WorkState[]>> = {
	work: ["found", "building", "proposed"],
	here: ["built", "reviewing", "second-look", "proposed"],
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

/** The way of a piece of work. What its own doesn't know is a step before GitHub. */
export function wayOf({ kind, state }: Pick<WorkItem, "kind" | "state">): Way {
	const own = kind === "pull" ? "pull" : "work";
	return TABLES[own].some(({ from, to }) => to === state || from.includes(state)) ? own : "here";
}
