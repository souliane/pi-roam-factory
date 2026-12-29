// When what runs: pure functions over the rows as they are now, and the count of what may look at GitHub. The store asks
// them at every pass and starts what they name.

import { compareText, type EpochMs, epochPlus, equal, NO_TIME, NO_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { pauseAfter } from "../shared/pause-after.ts";
import type { Glance } from "./engine/glance.ts";
import { type Loop, loopOf, MOST_AGENTS, type Task } from "./engine/shapes.ts";
import { INSTRUCTIONS } from "./instructions.generated.ts";
import type { ItemLine } from "./item-tables.ts";
import { type Agent, NEW_AGENT, type Room, type UnderWay, unfilled, type Waiting } from "./room.ts";
import type { FactoryLine, LoopLine, LoopRunLine, RepositoryLine, SessionLine } from "./tables.ts";

/** How many engine processes may run at once, over all repositories. */
export const TICKS_MAX = 3;

const MINUTE = 60_000;

/** How often every repository is glanced at: what only GitHub knows is seen within a minute. */
export const GLANCE_MS = 15_000;
/** The same while little is left of GitHub's allowance. */
const RARE_GLANCE_MS = 5 * MINUTE;

/** A loop looks anyway, should no glance show it anything new: for what a glance doesn't show. */
const ANYWAY_MS = 15 * MINUTE;
/** The same in a repository in which nothing is open: many of them would use up what the busy ones need. */
const QUIET_MS = 60 * MINUTE;
/** And after a look that failed, at the latest. */
const AGAIN_MS = 5 * MINUTE;
/** And where it waits for checks whose end a glance may not show: with the look itself, within a minute. */
const UNSEEN_MS = 45_000;

/** How long until another look may start that Factory didn't ask for itself, and how many can be saved up, or owed. */
const LOOK_EVERY_MS = 18_000;
const LOOKS_SAVED = 30;
/** The same while little is left of GitHub's allowance, when none is saved up. */
const LITTLE_LOOK_EVERY_MS = 3 * MINUTE;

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
 * repositories are. While little is left, or GitHub refuses, far fewer start.
 */
export class Looks {
	/** Until when the looks taken so far are paid for. */
	#paidUntil = 0;
	/** Until when it holds back, and from when on the next one may start so long. */
	#littleUntil = 0;
	#nextIfLittle = 0;

	/** GitHub says at `now` that little is left, or refuses. Returns until when a glance that heard it rests. */
	holdBack(now: EpochMs): EpochMs {
		const glanceAgain = epochPlus(now, RARE_GLANCE_MS);
		// Past that glance, which says whether it still is so.
		this.#littleUntil = epochPlus(glanceAgain, MINUTE);
		return glanceAgain;
	}

	/** Whether GitHub still wants to be asked less often at `now`. */
	isHeld(now: EpochMs): boolean {
		return now < this.#littleUntil;
	}

	/** How many more may start at `now`. */
	spare(now: EpochMs): number {
		const left = now + LOOKS_SAVED * LOOK_EVERY_MS - Math.max(this.#paidUntil, now);
		const saved = Math.max(0, Math.floor(left / LOOK_EVERY_MS));
		if (!this.isHeld(now)) return saved;
		return now < this.#nextIfLittle ? 0 : Math.min(saved, 1);
	}

	/**
	 * Counts `count` looks that start at `now`, whoever asked. Those that were asked for are owed where nothing is saved up,
	 * but never more than can be saved: GitHub's news is not shut out for long.
	 */
	take(count: number, now: EpochMs): void {
		const paid = Math.max(this.#paidUntil, now) + count * LOOK_EVERY_MS;
		this.#paidUntil = Math.min(paid, now + 2 * LOOKS_SAVED * LOOK_EVERY_MS);
		if (count > 0 && now >= this.#nextIfLittle) this.#nextIfLittle = now + LITTLE_LOOK_EVERY_MS;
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

/** Whether there is an instruction for `task`: a session of another one, as 0.0.2 had it, is only stopped. */
export function isShippedTask(task: string): boolean {
	return INSTRUCTIONS[task] !== undefined;
}

/** What a waiting session waits for (`ItemLine.waits`). */
export type WaitsFor = "place" | "taken" | "off" | "busy" | "setup" | "hold";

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
 * `full`: the factories whose machine gets no further agent now (`holdUps`), with why in words; `held`: the repositories
 * whose setup failed (`placeKey`), each with the keys of the work that repairs it, which starts all the same.
 */
export type Circumstances = {
	readonly full: ReadonlyMap<string, string>;
	readonly held: ReadonlyMap<string, ReadonlySet<string>>;
	/** By session: what a person said about the turn of its work, where they did. */
	readonly turns: ReadonlyMap<string, ItemLine["turn"]>;
	/** The session that repairs a red default branch and comes before all others (`leaderOf`), if one waits. */
	readonly leader?: string | undefined;
	readonly now: EpochMs;
};

type Place = Pick<FactoryLine, "factory" | "location" | "pausedUntil">;

/** A session that works or is still being stopped, as far as the room on its machine goes. */
type Busy = Pick<SessionLine, "factory" | "asking" | "session" | "machine" | "madeAt">;

/**
 * Each factory with work that waits, with what its machine says (`rooms`) and the agents at work there. `busy`: the
 * sessions that work or are still being stopped, of every factory.
 */
export function waitingAt(
	rooms: ReadonlyMap<string, Room>,
	factories: readonly Place[],
	busy: readonly Busy[],
	now: EpochMs,
): ReadonlyMap<string, Waiting> {
	return new Map(
		factories.flatMap(({ factory, location }) => {
			const room = rooms.get(factory);
			if (room === undefined) return [];
			return [[factory, { room, agents: agentsOn(location?.machine, factories, busy, now) }]];
		}),
	);
}

/**
 * What of ours a new folder of `loop` in `factory` has to leave room for on its machine: the folders of the agents at work
 * that are still to be filled, and those of the sessions that wait and start before it: builds that wait hold no review
 * back.
 */
export function underWayFor(
	{ factory, loop }: { readonly factory: FactoryLine["factory"]; readonly loop: Loop },
	factories: readonly Place[],
	{
		waiting,
		busy,
	}: { readonly waiting: readonly Pick<SessionLine, "factory" | "task">[]; readonly busy: readonly Busy[] },
	now: EpochMs,
): UnderWay {
	const machineOf = (of: FactoryLine["factory"]) => factories.find((each) => each.factory === of)?.location?.machine;
	const machine = machineOf(factory);
	const agents = agentsOn(machine, factories, busy, now);
	const isAhead = (task: Task) => ORDER.indexOf(task) <= ORDER.indexOf(loop);
	const ahead = waiting.filter((row) => isAhead(row.task) && machineOf(row.factory) === machine).length;
	return { unfilled: unfilled(agents, now) + ahead, isAlone: agents.length + ahead === 0 };
}

/**
 * Those at work on `machine`. One that waits for a person's answer takes no place, and one that isn't made yet does
 * nothing while its factory pauses.
 */
function agentsOn(
	machine: string | undefined,
	factories: readonly Place[],
	busy: readonly Busy[],
	now: EpochMs,
): readonly Agent[] {
	const known = new Map(factories.map((each) => [each.factory, each]));
	const atWork = busy.filter(({ asking, session, factory }) => {
		const isStuck = session === NO_WORKSPACE && (known.get(factory)?.pausedUntil ?? NO_TIME) > now;
		return !(asking || isStuck);
	});
	// A made one stays where it is, whatever machine the settings say now.
	const there = atWork.filter((row) => (row.machine || known.get(row.factory)?.location?.machine) === machine);
	return there.map(({ session, madeAt }) => ({ since: madeAt, isMade: session !== NO_WORKSPACE }));
}

/** A session that works, or is still being stopped. */
export type AtWork = Pick<SessionLine, "name" | "key" | "branch" | "asking">;

/**
 * The waiting sessions that start now: the repair of a red default branch that leads, what a person wants first, then
 * repairs, then reviews, then new work, the oldest first in each. At most `MOST_AGENTS` work at once over every factory here, those that wait for a person's answer not
 * counted, and a machine gets one of them now, since the next waits until that one shows in its figures. No two are at
 * one piece of work or branch. One waits while its factory pauses or its machine is full (`full`), one on hold until that
 * is taken back, and one of a loop that is off until it is on, unless a person ran it by hand.
 */
export function startable(
	waiting: readonly SessionLine[],
	atWork: readonly AtWork[],
	factories: readonly Pick<FactoryLine, "factory" | "location" | "pausedUntil">[],
	loops: readonly Pick<LoopLine, "factory" | "loop" | "on">[],
	{ full, held, turns, leader, now }: Circumstances,
): Starts {
	const known = new Map(factories.map((each) => [each.factory, each]));
	const on = new Set(loops.filter((loop) => loop.on).map(({ factory, loop }) => `${factory} ${loop}`));
	const working = atWork.filter(({ asking }) => !asking).length;
	const isRunning = (row: SessionLine) => (known.get(row.factory)?.pausedUntil ?? Number.POSITIVE_INFINITY) <= now;
	const chosen: SessionLine[] = [];
	const later: Starts["later"][number][] = [];
	/** The machines that get one now. */
	const started = new Set<string | undefined>();
	const machineOf = (row: SessionLine) => known.get(row.factory)?.location?.machine;
	const waitsFor = (row: SessionLine): WaitsFor | undefined => {
		const mayNot = whyNotYet(row, on, { held, turns });
		if (mayNot !== undefined) return mayNot;
		if (isTaken(row, [...atWork, ...chosen])) return "taken";
		if (!isRunning(row) || working + chosen.length >= MOST_AGENTS) return "place";
		return full.has(row.factory) || started.has(machineOf(row)) ? "busy" : undefined;
	};
	for (const row of inOrder(waiting, turns, leader)) {
		const waits = waitsFor(row);
		if (waits === undefined) {
			chosen.push(row);
			started.add(machineOf(row));
		} else later.push({ row, waits, busy: waits === "busy" ? (full.get(row.factory) ?? NEW_AGENT) : "" });
	}
	return { now: chosen, later };
}

/** Whether another agent is at this piece of work already, or on its branch. */
function isTaken({ name, key, branch }: SessionLine, others: readonly AtWork[]): boolean {
	return others.some(
		(each) => each.name === name && (each.key === key || (branch !== null && each.branch === branch)),
	);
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

function inOrder(
	waiting: readonly SessionLine[],
	turns: Circumstances["turns"],
	leader: Circumstances["leader"],
): readonly SessionLine[] {
	const isFirst = ({ run }: SessionLine) => turns.get(run) === "first";
	const rank = (row: SessionLine) => (isFirst(row) ? -1 : ORDER.indexOf(row.task));
	const sorted = [...waiting].sort((a, b) => rank(a) - rank(b) || compareText(a.run, b.run));
	const leads = sorted.find(({ run }) => run === leader);
	if (leads === undefined) return sorted;
	const others = sorted.filter((row) => row !== leads);
	// What a person wants first in the same repository can't be merged without it; elsewhere their word comes first.
	const inItsPlace = others.findIndex((row) => isFirst(row) && placeKey(row) === placeKey(leads));
	return others.toSpliced(inItsPlace < 0 ? others.filter(isFirst).length : inItsPlace, 0, leads);
}

/** A session at the repair of a red default branch, or at its pull request. `isFirstTry`: no second try of either. */
export type Mending = Pick<SessionLine, "run"> & {
	/** The repair: the same for its pull request. */
	readonly repair: string;
	readonly isAtWork: boolean;
	readonly isFirstTry: boolean;
};

/**
 * The run of the session that comes before all others. Only one repair has that lead over all repositories, the one at work
 * or else the oldest: a check that is red now and then makes a new one each time, and must not keep the others from their
 * places.
 */
export function leaderOf(all: readonly Mending[]): string | undefined {
	const oldest = all.toSorted((a, b) => Number(b.isAtWork) - Number(a.isAtWork) || compareText(a.run, b.run));
	const leading = oldest[0]?.repair;
	return oldest.find((each) => each.repair === leading && !each.isAtWork && each.isFirstTry)?.run;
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

/** As the look said (`TickOutput`). `isQuiet`: only where a glance shows the repository, or news would wait as long. */
export type Pace = Partial<Readonly<Record<"endsUnseen" | "isQuiet", boolean>>>;

/**
 * When a loop looks next, at the latest, after it ended at `now`. `failures`: `null` after a good look; else how many in a
 * row trying again may help: sooner, then slower.
 */
export function nextRun(now: EpochMs, failures: number | null, { endsUnseen, isQuiet }: Pace = {}): EpochMs {
	const anyway = isQuiet ? QUIET_MS : ANYWAY_MS;
	if (failures === null) return epochPlus(now, endsUnseen ? UNSEEN_MS : anyway);
	return epochPlus(now, failures === 0 ? AGAIN_MS : Math.min(AGAIN_MS, pauseAfter(failures)));
}

/** A repository of a factory, as one text. */
export function placeKey({ factory, name }: Pick<Due, "factory" | "name">): string {
	return `${factory} ${name}`;
}
