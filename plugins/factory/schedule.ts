// When what runs: pure functions over the rows as they are now. The store asks them at every pass and starts what they
// name.

import { compareText, type EpochMs, epochPlus, NO_TIME } from "@earendil-works/pi-roam/v1";
import { pauseAfter } from "../shared/pause-after.ts";
import type { Loop, Task } from "./engine/shapes.ts";
import type { ItemLine } from "./item-tables.ts";
import type { FactoryLine, LoopLine, LoopRunLine, RepositoryLine, SessionLine } from "./tables.ts";

/** How many engine processes may run at once, over all repositories. */
export const TICKS_MAX = 3;

const MINUTE = 60_000;

/** One loop in one repository. */
export type Due = Pick<LoopRunLine, "factory" | "name" | "loop"> & { readonly byHand: boolean };

/**
 * The loops to run now: those a person or an answer asked for, then those whose time has come, the longest due first;
 * at most one per repository, and `TICKS_MAX` in all with those that run already.
 */
export function dueLoops(runs: readonly LoopRunLine[], now: EpochMs): Due[] {
	const busy = new Set(runs.filter(({ running }) => running).map(placeKey));
	const free = Math.max(0, TICKS_MAX - busy.size);
	const due = runs
		.filter((run) => run.wanted !== "" || (run.nextRunAt !== NO_TIME && run.nextRunAt <= now))
		.sort((a, b) => Number(b.wanted !== "") - Number(a.wanted !== "") || a.nextRunAt - b.nextRunAt);
	const chosen: Due[] = [];
	for (const run of due) {
		if (chosen.length === free) break;
		if (busy.has(placeKey(run))) continue;
		busy.add(placeKey(run));
		chosen.push({ factory: run.factory, name: run.name, loop: run.loop, byHand: run.wanted === "hand" });
	}
	return chosen;
}

/** What is started first: what is nearest to its end. */
const ORDER: readonly Task[] = ["ship", "second", "review", "code"];

/** Whether `loop` is one of the shipped ones, which the engine runs. */
export function isShippedLoop(loop: string): loop is Loop {
	return loop === "code" || loop === "review" || loop === "ship";
}

/** The loop a session belongs to: a second look is a part of Reviewing. */
export function loopOf(task: Task): Loop {
	return task === "second" ? "review" : task;
}

/** What a waiting session waits for (`ItemLine.waits`). */
export type WaitsFor = "place" | "off" | "busy" | "setup" | "hold";

/** The waiting sessions that start now, and what every other one waits for. */
export type Starts = {
	readonly now: readonly SessionLine[];
	readonly later: readonly {
		readonly row: SessionLine;
		readonly waits: WaitsFor;
		/** With `busy`: how full its machine is, in words. */
		readonly busy: string;
	}[];
};

/**
 * `full`: the factories whose machine is, with why in words; `held`: the repositories whose setup failed (`placeKey`), each with the keys of the work that repairs it, which starts
 * all the same.
 */
export type Circumstances = {
	readonly full: ReadonlyMap<string, string>;
	readonly held: ReadonlyMap<string, ReadonlySet<string>>;
	/** By session: what a person said about the turn of its work, where they did. */
	readonly turns: ReadonlyMap<string, ItemLine["turn"]>;
	readonly now: EpochMs;
};

/**
 * The one count of agents at work over all repositories (the engine only keeps the queue of each short).
 *
 * The waiting sessions that find a free place now: what a person wants first, then repairs, then reviews, then new work, the oldest first in each. A
 * factory has room while fewer sessions work, over every factory here, than it allows, its machine isn't full (`full`)
 * and it doesn't pause. One on hold waits until that is taken back, and one of a loop that is off waits until it is on, unless a person ran it by hand.
 */
export function startable(
	waiting: readonly SessionLine[],
	working: number,
	factories: readonly Pick<FactoryLine, "factory" | "agents" | "pausedUntil">[],
	loops: readonly Pick<LoopLine, "factory" | "loop" | "on">[],
	{ full, held, turns, now }: Circumstances,
): Starts {
	const limits = new Map(
		factories.map(({ factory, agents, pausedUntil }) => [factory, pausedUntil > now ? 0 : agents]),
	);
	const on = new Set(loops.filter((loop) => loop.on).map(({ factory, loop }) => `${factory} ${loop}`));
	const chosen: SessionLine[] = [];
	const later: Starts["later"][number][] = [];
	const waitsFor = (row: SessionLine): WaitsFor | undefined => {
		const mayNot = whyNotYet(row, on, { held, turns });
		if (mayNot !== undefined) return mayNot;
		const isRoom = working + chosen.length < (limits.get(row.factory) ?? 0);
		if (!isRoom) return "place";
		return full.has(row.factory) ? "busy" : undefined;
	};
	for (const row of inOrder(waiting, turns)) {
		const waits = waitsFor(row);
		if (waits === undefined) chosen.push(row);
		else later.push({ row, waits, busy: waits === "busy" ? (full.get(row.factory) ?? "") : "" });
	}
	return { now: chosen, later };
}

/** What keeps a session from starting however much room there is. */
function whyNotYet(
	row: SessionLine,
	on: ReadonlySet<string>,
	{ held, turns }: Pick<Circumstances, "held" | "turns">,
): WaitsFor | undefined {
	if (turns.get(row.run) === "hold") return "hold";
	if (!row.byHand && !on.has(`${row.factory} ${loopOf(row.task)}`)) return "off";
	return held.get(placeKey(row))?.has(row.key) === false ? "setup" : undefined;
}

function inOrder(waiting: readonly SessionLine[], turns: Circumstances["turns"]): readonly SessionLine[] {
	const rank = ({ run, task }: SessionLine) => (turns.get(run) === "first" ? -1 : ORDER.indexOf(task));
	return [...waiting].sort((a, b) => rank(a) - rank(b) || compareText(a.run, b.run));
}

/** How long after its last check a repository with something to put right is checked again. */
const RECHECK_MS = 5 * MINUTE;

/** The same where trying again may be all it needs, such as a machine that isn't up yet. */
const RETRY_MS = MINUTE;

/** Whether a repository's last check found something, and is old enough to look whether that is still so. */
export function wantsAnotherCheck(
	{ checking, checkedAt, failure, warnings }: Pick<RepositoryLine, "checking" | "checkedAt" | "failure" | "warnings">,
	now: EpochMs,
): boolean {
	const isWell = failure === null && (warnings.check ?? []).length === 0;
	const pause = failure?.retry === true ? RETRY_MS : RECHECK_MS;
	return !(isWell || checking) && checkedAt + pause <= now;
}

/** When a loop runs next after it ended at `now`; `failures` in a row that trying again may help: sooner, then slower. */
export function nextRun(now: EpochMs, everyMinutes: number, failures: number): EpochMs {
	const usual = everyMinutes * MINUTE;
	return epochPlus(now, failures === 0 ? usual : Math.min(usual, pauseAfter(failures)));
}

/** A repository of a factory, as one text. */
export function placeKey({ factory, name }: Pick<Due, "factory" | "name">): string {
	return `${factory} ${name}`;
}
