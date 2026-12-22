// Whether a machine has room for one more session: its free memory and disk, and how short it is of memory and processors,
// as Linux tells it (`/proc/pressure`). The load average says nothing here: it counts programs that give way to others.
// An agent mostly waits for its model, so processors hold a session up for some minutes only (`Patience`).

import { type Context, type EpochMs, epochPlus } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";

/** Less than this free is full. */
const MEMORY_MIN_KB = 1024 * 1024;
const DISK_MIN_KB = 3 * 1024 * 1024;

/** So much of the last minute something had to wait for memory, or for a processor: full, in per cent. */
const MEMORY_SHORT = 20;
const PROCESSORS_SHORT = 60;

/** How long processors alone hold a session up. */
const PATIENCE_MS = 10 * 60_000;

/** Why a machine is too full for another session; `text` is in words, with the figure. */
export type Full = { readonly of: "memory" | "disk" | "processors"; readonly text: string };

/** Prints a name and a figure on each line: free KB, and per cent of the last minute. A machine without one leaves it out. */
const PROBE = [
	"sed -n 's/^MemAvailable: *\\([0-9]*\\).*/memory \\1/p' /proc/meminfo 2>/dev/null",
	"for of in memory cpu; do",
	'sed -n "s/^some .*avg60=\\([0-9.]*\\).*/$of-short \\1/p" /proc/pressure/$of 2>/dev/null',
	"done",
	'df -Pk "$1" | awk \'NR==2 {print "disk", $4}\'',
].join("\n");

/** Why `folder`'s machine is too full for another session; `undefined`: it isn't, or it doesn't say. */
export async function fullness(
	{ env }: Pick<MachineHost, "env">,
	folder: string,
	context: Context,
): Promise<Full | undefined> {
	let text = "";
	const options = {
		timeout: 20,
		env: { LC_ALL: "C" },
		onOutput: (part: string, _context: Context, { stream }: { readonly stream: string }) => {
			if (stream === "stdout") text += part;
		},
	};
	const ran = await env.exec(["/bin/sh", "-c", PROBE, "sh", folder], options, context);
	return ran.ok ? fullnessIn(text) : undefined;
}

/** `fullness`, from what the probe printed. The figures are rounded, so that a line of the Board changes seldom. */
export function fullnessIn(printed: string): Full | undefined {
	const figures = new Map(
		printed.split("\n").map((line) => {
			const [name = "", figure] = line.split(" ");
			return [name, Number(figure)];
		}),
	);
	const memory = figures.get("memory") ?? Number.POSITIVE_INFINITY;
	const disk = figures.get("disk") ?? Number.POSITIVE_INFINITY;
	const memoryShort = figures.get("memory-short") ?? 0;
	const processorsShort = figures.get("cpu-short") ?? 0;
	if (memory < MEMORY_MIN_KB) return { of: "memory", text: `${gigabytes(memory)} of memory free` };
	if (disk < DISK_MIN_KB) return { of: "disk", text: `${gigabytes(disk)} of disk free` };
	if (memoryShort > MEMORY_SHORT) return { of: "memory", text: `short of memory ${tens(memoryShort)} of the time` };
	if (processorsShort > PROCESSORS_SHORT)
		return { of: "processors", text: `short of processors ${tens(processorsShort)} of the time` };
	return undefined;
}

const gigabytes = (kilobytes: number) => `${(kilobytes / 1024 / 1024).toFixed(1)} GB`;
const tens = (percent: number) => `${Math.round(percent / 10) * 10} %`;

/** Since when whom waits for processors alone: after some minutes they hold nobody up any more. */
export class Patience {
	#since: ReadonlyMap<string, EpochMs> = new Map();

	/** Of everyone who waits now and finds their machine `full`, those it still holds up. */
	held(full: ReadonlyMap<string, Full>, now: EpochMs): ReadonlyMap<string, string> {
		const busy = [...full].filter(([, { of }]) => of === "processors").map(([who]) => who);
		this.#since = new Map(busy.map((who) => [who, this.#since.get(who) ?? now]));
		const isOver = (who: string) => epochPlus(this.#since.get(who) ?? now, PATIENCE_MS) <= now;
		return new Map([...full].filter(([who]) => !isOver(who)).map(([who, { text }]) => [who, text]));
	}
}
