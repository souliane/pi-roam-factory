// Whether a machine has room for one more session: its free memory and disk, how short it is of memory, and its load,
// as Linux tells them (`/proc`). The load counts all programs of the machine that run or wait for a processor or the
// disk, also those that give way to others: the factory gives way to them, too. Tests run in bursts, and between two of
// them processors are free while the next one is on its way: so the load of the last minute is asked, and that of the
// last five. And a machine gets one agent after the other, so that not all begin at the same time (`holdUps`). It reads
// long before its tests take their memory, and its packages reach the disk after it began: so what has to be free grows
// with the agents at work.

import { type Context, type EpochMs, epochPlus } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import type { TickInput } from "./engine/shapes.ts";

/** What stays free for the machine, for Pi above all: with less it is full. */
const MEMORY_MIN_KB = 1024 * 1024;
const DISK_MIN_KB = 3 * 1024 * 1024;
const INODES_MIN = 40_000;

/** The most one agent's share of memory comes to: with much memory for each processor, more would keep agents out. */
const SHARE_MAX_KB = 2 * 1024 * 1024;

/** What a folder takes once its packages are there, and how long after its session an agent may still be bringing them. */
const FOLDER_KB = 1024 * 1024;
const FILLS_MS = 10 * 60_000;

/** So much of the last minute something had to wait for memory: full, in per cent. */
const MEMORY_SHORT = 20;

/** How long after one agent the next may begin. What is set aside for each keeps memory and disk free, not this pause. */
export const PAUSE_MS = 30_000;

/** How many work at once on a machine that doesn't say how much memory is free, so that nobody knows what it carries. */
const UNTOLD_AGENTS = 2;

/** Why a machine gets no agent right after another one. */
export const NEW_AGENT = "the agent before has just begun";
const UNTOLD = `it doesn't say how much memory is free, so ${UNTOLD_AGENTS} agents work there at most`;

/** Why a machine is too full for another session; `text` is in words, with the figure. */
type Full = { readonly of: "memory" | "disk" | "processors"; readonly text: string };

/** What a machine says is free, in KB and in files; `share`: the memory one agent may come to need. Left out: not told. */
type Figures = {
	readonly memory?: number;
	readonly share?: number;
	readonly disk?: number;
	readonly inodes?: number;
};

/** What a machine says of its room. `untold`: nothing speaks against one more, but not how much memory is free. */
export type Room = Figures & ({ readonly kind: "free" | "untold" } | ({ readonly kind: "full" } & Full));

/** Prints a name and a figure on each line: KB, files, processors, load, and per cent of the last minute. Untold: left out. */
const PROBE = [
	"sed -n 's/^MemTotal: *\\([0-9]*\\).*/memory-total \\1/p; s/^MemAvailable: *\\([0-9]*\\).*/memory \\1/p' /proc/meminfo 2>/dev/null",
	"nproc 2>/dev/null | sed 's/^/processors /'",
	// All processors of the machine: the load is that of the whole one, also where `nproc` counts fewer, as in a container.
	"grep -c '^cpu[0-9]' /proc/stat 2>/dev/null | sed 's/^/cpus /'",
	'awk \'{print "load-1", $1; print "load-5", $2}\' /proc/loadavg 2>/dev/null',
	"sed -n 's/^some .*avg60=\\([0-9.]*\\).*/memory-short \\1/p' /proc/pressure/memory 2>/dev/null",
	'df -Pk "$1" | awk \'NR==2 {print "disk", $4}\'',
	// A file system that counts none, or a `df` that names its columns otherwise, tells nothing.
	'df -Pi "$1" 2>/dev/null | awk \'NR==1 {told = $2 == "Inodes"} NR==2 && told && $2 > 0 {print "inodes", $4}\'',
].join("\n");

/** What `folder`'s machine says of its room for another session. */
export async function roomOf({ env }: Pick<MachineHost, "env">, folder: string, context: Context): Promise<Room> {
	let text = "";
	const options = {
		timeout: 20,
		env: { LC_ALL: "C" },
		onOutput: (part: string, _context: Context, { stream }: { readonly stream: string }) => {
			if (stream === "stdout") text += part;
		},
	};
	const ran = await env.exec(["/bin/sh", "-c", PROBE, "sh", folder], options, context);
	return roomIn(ran.ok ? text : "");
}

/** `roomOf`, from what the probe printed. */
export function roomIn(printed: string): Room {
	const figures = new Map(
		printed.split("\n").map((line) => {
			const [name = "", figure] = line.split(" ");
			return [name, Number(figure)];
		}),
	);
	const total = figures.get("memory-total");
	const processors = figures.get("processors");
	const free = {
		memory: figures.get("memory"),
		// The share of one agent follows from the machine: its memory by its processors, as many as test runners use.
		share: total === undefined || processors === undefined ? undefined : Math.min(total / processors, SHARE_MAX_KB),
		disk: figures.get("disk"),
		inodes: figures.get("inodes"),
	};
	const full = fullnessIn(figures);
	if (full !== undefined) return { kind: "full", ...full, ...free };
	return { kind: figures.has("memory") ? "free" : "untold", ...free };
}

/** Why these figures say it is full. They are rounded, so that a line of the Board changes seldom. */
function fullnessIn(figures: ReadonlyMap<string, number>): Full | undefined {
	const memory = figures.get("memory") ?? Number.POSITIVE_INFINITY;
	const disk = figures.get("disk") ?? Number.POSITIVE_INFINITY;
	const inodes = figures.get("inodes") ?? Number.POSITIVE_INFINITY;
	const memoryShort = figures.get("memory-short") ?? 0;
	if (memory < MEMORY_MIN_KB) return { of: "memory", text: `${gigabytes(memory)} of memory free` };
	if (disk < DISK_MIN_KB) return { of: "disk", text: `${gigabytes(disk)} of disk free` };
	if (inodes < INODES_MIN) return { of: "disk", text: inodesFree(inodes) };
	if (memoryShort > MEMORY_SHORT) return { of: "memory", text: `short of memory ${tens(memoryShort)} of the time` };
	return loadedIn(figures);
}

/** One processor stays free, and half of a small machine is used: at that line, by either load, it is full. */
function loadedIn(figures: ReadonlyMap<string, number>): Full | undefined {
	const processors = figures.get("cpus");
	if (!processors) return undefined;
	const line = Math.max(processors / 2, processors - 1);
	const five = figures.get("load-5") ?? 0;
	if (Math.max(five, figures.get("load-1") ?? 0) < line) return undefined;
	// A load itself would make a new line of the Board at nearly every look. So what is said is what it is over: `line`,
	// doubled as often as the load of the last five minutes has it.
	let over = line;
	while (five >= 2 * over) over *= 2;
	const on = `${processors} processor${processors === 1 ? "" : "s"}`;
	return { of: "processors", text: `load over ${over} on ${on}` };
}

const gigabytes = (kilobytes: number) => `${(kilobytes / 1024 / 1024).toFixed(1)} GB`;
const tens = (percent: number) => `${Math.round(percent / 10) * 10} %`;
const inodesFree = (count: number) => `${Math.floor(count / 1000) * 1000} inodes free on its disk`;

/** One at work: since when it was taken on, or, once it has its session, since that was made. */
export type Agent = { readonly since: EpochMs; readonly isMade: boolean };

/** One with work that waits: what its machine says, and the agents at work there. */
export type Waiting = { readonly room: Room; readonly agents: readonly Agent[] };

/** Of everyone who waits, why their machine gets no further agent now, in words; no entry: it may get one. */
export function holdUps(waiting: ReadonlyMap<string, Waiting>, now: EpochMs): ReadonlyMap<string, string> {
	const held = new Map<string, string>();
	for (const [who, each] of waiting) {
		const why = tooFull(each) ?? tooTight(each, now) ?? tooSoon(each, now);
		if (why !== undefined) held.set(who, why);
	}
	return held;
}

/**
 * Why its machine takes nobody on. A load holds up no first one, or a busy neighbour could stop all work for good; and
 * it says how much of it may be ours.
 */
function tooFull({ room, agents }: Waiting): string | undefined {
	if (room.kind !== "full") return undefined;
	if (room.of !== "processors") return room.text;
	if (agents.length === 0) return undefined;
	return `${room.text}, ${agents.length} agent${agents.length === 1 ? "" : "s"} at work there`;
}

/**
 * Why what is free doesn't reach for one more beside those at work: the machine's rest, and for each of them and the new
 * one its share of memory, and on the disk its folder where that isn't filled yet. An empty machine needs the rest alone:
 * a small one may never have a share more, and would get no agent at all.
 */
function tooTight({ room, agents }: Waiting, now: EpochMs): string | undefined {
	if (agents.length === 0) return undefined;
	const { memory = Number.POSITIVE_INFINITY, share = MEMORY_MIN_KB, disk = Number.POSITIVE_INFINITY } = room;
	const forMemory = MEMORY_MIN_KB + share * (agents.length + 1);
	if (memory < forMemory) return tight("memory", memory, forMemory);
	const forDisk = DISK_MIN_KB + FOLDER_KB * (unfilled(agents, now) + 1);
	return disk < forDisk ? tight("disk", disk, forDisk) : undefined;
}

const tight = (of: string, free: number, needed: number) =>
	`${gigabytes(free)} of ${of} free, one more agent needs ${gigabytes(needed)}`;

/** How many of them have their folder still to fill: its setup runs, or the agent brings the packages itself. */
export function unfilled(agents: readonly Agent[], now: EpochMs): number {
	return agents.filter(({ since, isMade }) => !isMade || epochPlus(since, FILLS_MS) > now).length;
}

/** Why a machine that has the room gets no further agent now all the same. */
function tooSoon({ room, agents }: Waiting, now: EpochMs): string | undefined {
	if (room.kind === "untold" && agents.length >= UNTOLD_AGENTS) return UNTOLD;
	return agents.some(({ since }) => epochPlus(since, PAUSE_MS) > now) ? NEW_AGENT : undefined;
}

/** What of ours a new folder has to leave room for: the folders that are still to be filled; `isAlone`: nothing is there. */
export type UnderWay = { readonly unfilled: number; readonly isAlone: boolean };

/**
 * How many more folders the disk of a machine that says `room` has room for, and what to say of work that gets none;
 * `undefined`: it doesn't say what is free. Where nothing of ours is, one is made as long as the disk isn't full.
 */
export function foldersFor(room: Room, { unfilled, isAlone }: UnderWay): TickInput["folders"] {
	const { disk, inodes = Number.POSITIVE_INFINITY } = room;
	if (disk === undefined) return undefined;
	if (inodes < INODES_MIN) return { most: 0, why: inodesFree(inodes) };
	const why = `${gigabytes(disk)} of disk free`;
	if (disk < DISK_MIN_KB) return { most: 0, why };
	const most = Math.floor((disk - DISK_MIN_KB) / FOLDER_KB) - unfilled;
	return { most: Math.max(isAlone ? 1 : 0, most), why };
}
