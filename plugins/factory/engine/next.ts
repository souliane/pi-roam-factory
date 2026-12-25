// What a tick leaves that can be taken on at once, with nothing new from GitHub or from a person.

import { onlyTheLastTryIsLeft } from "./case-repairs.ts";
import { CARDS, type Event, TASKS } from "./flow.ts";
import type { Item, Loop, TickOutput } from "./shapes.ts";

/** How long GitHub takes to start the checks of a pull request that was just opened. */
const CHECKS_START_MS = 5000;
/** And until it is asked again where it wasn't ready. */
const NOT_YET_MS = 60_000;

const NOT_YET: Event = "GitHub isn't ready for it yet";

export type GoesOn = {
	/** The loops that look again by themselves. */
	readonly loops: ReadonlySet<Loop>;
	/** In how long. */
	readonly inMs: number;
};

/** After a tick of `loop`. `heard`: how many sessions' ends it was told; each freed a place. */
export function goesOn(loop: Loop, { items, steps }: Pick<TickOutput, "items" | "steps">, heard: number): GoesOn {
	// Work that only went to a session or to a card leaves nothing to take on, unless it gave a session's place back.
	const hasMoved = heard > 0 || steps.some(({ from, to }) => TASKS[from] || !(TASKS[to] || CARDS[to]));
	if (!hasMoved) return { loops: new Set(), inMs: 0 };
	const loops = new Set(items.flatMap(takenOnBy));
	// A pull request that was just opened is no line of work yet.
	const isOpened = steps.some(({ to }) => to === "proposed");
	if (isOpened) loops.add("review");
	if (steps.some(({ when }) => when === NOT_YET)) {
		loops.add(loop);
		return { loops, inMs: NOT_YET_MS };
	}
	return { loops, inMs: isOpened ? CHECKS_START_MS : 0 };
}

/** The loop that takes a piece of work on from where it is; none: a session, a person or GitHub comes first. */
function takenOnBy(item: Item): readonly Loop[] {
	const { kind, state, unsent } = item;
	const isOnlyHere = unsent !== null;
	switch (state) {
		case "built":
			return ["review"];
		// A pull request of ours that is broken isn't reviewed but repaired.
		case "found":
			if (isOnlyHere) return [];
			return kind === "pull" ? ["review", "ship"] : ["code"];
		// What was read here and passed goes out as soon as nothing goes before it.
		case "findings":
		case "ready":
			return isOnlyHere || kind === "pull" ? ["ship"] : [];
		case "aside":
			return onlyTheLastTryIsLeft(item) ? [loopOfTheLastTry(item)] : [];
		default:
			return [];
	}
}

function loopOfTheLastTry({ kind, unsent }: Item): Loop {
	return kind === "pull" || unsent !== null ? "ship" : "code";
}
