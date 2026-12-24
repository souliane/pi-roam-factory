// When what runs: pure functions over the rows as they are now, and the count of what may look at GitHub. The store asks
// them at every pass and starts what they name.

import { compareText, type EpochMs, epochPlus, equal, NO_TIME } from "@earendil-works/pi-roam/v1";
import { pauseAfter } from "../shared/pause-after.ts";
import type { Glance } from "./engine/glance.ts";
import type { Loop, Task } from "./engine/shapes.ts";
import type { ItemLine } from "./item-tables.ts";
import type { FactoryLine, LoopLine, LoopRunLine, RepositoryLine, SessionLine } from "./tables.ts";

/** How many engine processes may run at once, over all repositories. */
export const TICKS_MAX = 3;

const MINUTE = 60_000;

/** How often every repository is glanced at: what only GitHub knows is seen within a minute. */
export const GLANCE_MS = 15_000;
/** The same while little is left of GitHub's allowance. */
export const RARE_GLANCE_MS = 5 * MINUTE;

/** A loop looks anyway, should no glance show it anything new: for what a glance doesn't show. */
const ANYWAY_MS = 15 * MINUTE;
/** And after a look that failed, at the latest. */
const AGAIN_MS = 5 * MINUTE;
/** And where it waits for checks whose end a glance may not show: with the look itself, within a minute. */
const UNSEEN_MS = 45_000;

/** How long until another look may start that Factory didn't ask for itself, and how many can be saved up, or owed. */
const LOOK_EVERY_MS = 18_000;
const LOOKS_SAVED = 30;

/** One loop in one repository. */
export type Due = Pick<LoopRunLine, "factory" | "name" | "loop"> & { readonly byHand: boolean };

/**
 * The loops to run now: those a person, an answer or Factory's own news asked for, then those whose time has come or that
 * GitHub has news for, the longest due first; at most one per repository, and `TICKS_MAX` in all with those that run
 * already. Of the last sort at most `spare` (`Looks`): what Factory knows by itself never waits for that.
 */
export function dueLoops(runs: readonly LoopRunLine[], now: EpochMs, spare = Number.POSITIVE_INFINITY): Due[] {
	const busy = new Set(runs.filter(({ running }) => running).map(placeKey));
	const free = Math.max(0, TICKS_MAX - busy.size);
	const due = runs
		.filter((run) => isDue(run, now))
		.sort((a, b) => Number(b.wanted !== "") - Number(a.wanted !== "") || a.nextRunAt - b.nextRunAt);
	const chosen: Due[] = [];
	let rationed = 0;
	for (const run of due) {
		if (chosen.length === free) break;
		if (busy.has(placeKey(run)) || (run.wanted === "" && rationed >= spare)) continue;
		rationed += run.wanted === "" ? 1 : 0;
		busy.add(placeKey(run));
		chosen.push({ factory: run.factory, name: run.name, loop: run.loop, byHand: run.wanted === "hand" });
	}
	return chosen;
}

function isDue({ wanted, nextRunAt }: LoopRunLine, now: EpochMs): boolean {
	return wanted === "hand" || wanted === "told" || (nextRunAt !== NO_TIME && nextRunAt <= now);
}

/**
 * Every look costs GitHub's allowance, which the agents share. So those that GitHub's news and the pace ask for are
 * rationed, over all factories. With the glances that stays below half of what a sign-in has in an hour, however busy ten
 * repositories are.
 */
export class Looks {
	/** Until when the looks taken so far are paid for. */
	#paidUntil = 0;

	/** How many more may start at `now`. */
	spare(now: EpochMs): number {
		const left = now + LOOKS_SAVED * LOOK_EVERY_MS - Math.max(this.#paidUntil, now);
		return Math.max(0, Math.floor(left / LOOK_EVERY_MS));
	}

	/**
	 * Counts `count` looks that start at `now`, whoever asked. Those that were asked for are owed where nothing is saved up,
	 * but never more than can be saved: GitHub's news is not shut out for long.
	 */
	take(count: number, now: EpochMs): void {
		const paid = Math.max(this.#paidUntil, now) + count * LOOK_EVERY_MS;
		this.#paidUntil = Math.min(paid, now + 2 * LOOKS_SAVED * LOOK_EVERY_MS);
	}
}

/**
 * The loops that GitHub has news for: it shows them something else than just before they last looked (`shown`, by
 * `loopKey`), and they neither look now, nor pause after a failure, nor are due anyway. One that hasn't looked since the
 * server started has news, too.
 */
export function withNews(
	runs: readonly LoopRunLine[],
	seen: ReadonlyMap<string, Glance>,
	shown: ReadonlyMap<string, unknown>,
	now: EpochMs,
): LoopRunLine[] {
	return runs.filter((run) => {
		const glance = seen.get(run.repository);
		// One that is off has no next run.
		const isResting = !run.running && run.failures === 0 && run.nextRunAt > now;
		if (!(isResting && glance !== undefined && isShippedLoop(run.loop))) return false;
		return !equal(shown.get(loopKey(run)), glance[run.loop]);
	});
}

/** A loop in a repository of a factory, as one text. */
export function loopKey({ factory, name, loop }: Pick<Due, "factory" | "name" | "loop">): string {
	return `${factory} ${name} ${loop}`;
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

/**
 * When a loop looks next, at the latest, after it ended at `now`. `failures`: `null` after a good look; else how many in a
 * row trying again may help: sooner, then slower. `endsUnseen`: as the look said (`TickOutput`).
 */
export function nextRun(now: EpochMs, failures: number | null, endsUnseen?: boolean): EpochMs {
	if (failures === null) return epochPlus(now, endsUnseen ? UNSEEN_MS : ANYWAY_MS);
	return epochPlus(now, failures === 0 ? AGAIN_MS : Math.min(AGAIN_MS, pauseAfter(failures)));
}

/** A repository of a factory, as one text. */
export function placeKey({ factory, name }: Pick<Due, "factory" | "name">): string {
	return `${factory} ${name}`;
}
