// Reading how much room a machine has: its load, its memory and its disk.

import type { Context, EpochMs } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import type { Room } from "./contract.ts";

/**
 * Prints the load of the last minute, the processors, the free and the whole memory in KB (nothing where it isn't
 * told), the free and the whole disk in KB: each after its name.
 */
const PROBE = [
	"echo \"load $(uptime | sed 's/.*load average[s]*: *//; s/[, ].*//')\"",
	'echo "processors $(getconf _NPROCESSORS_ONLN)"',
	"sed -n 's/^\\(MemAvailable\\|MemTotal\\): *\\([0-9]*\\).*/\\1 \\2/p' /proc/meminfo 2>/dev/null || true",
	`df -Pk "$1" | awk 'NR==2 {print "diskFree " $4; print "diskTotal " $2}'`,
].join("\n");

const PATIENCE_S = 20;

/** The figures of `machine` and of the disk its home folder is on; `undefined`: it can't be asked. */
export async function figuresFrom(
	{ env, home }: Pick<MachineHost, "env" | "home">,
	context: Context,
): Promise<ReadonlyMap<string, number> | undefined> {
	let text = "";
	const options = {
		timeout: PATIENCE_S,
		env: { LC_ALL: "C" },
		onOutput: (part: string, _context: Context, { stream }: { readonly stream: string }) => {
			if (stream === "stdout") text += part;
		},
	};
	const ran = await env.exec(["/bin/sh", "-c", PROBE, "sh", home], options, context);
	return ran.ok ? figuresIn(text) : undefined;
}

/** What the probe printed, without what is no figure. */
export function figuresIn(text: string): ReadonlyMap<string, number> {
	return new Map(
		text.split("\n").flatMap((line) => {
			const [name = "", value = ""] = line.trim().split(" ");
			return /^\d+(\.\d+)?$/.test(value) ? [[name, Number(value)] as const] : [];
		}),
	);
}

const UNKNOWN: Room = { at: null, away: false, load: null, processors: null, memory: null, disk: null };

/** What is known after a look at `now`; `figures`: what the machine said, `undefined`: nothing. */
export function roomAfter(before: Room | null, figures: ReadonlyMap<string, number> | undefined, now: EpochMs): Room {
	if (figures === undefined) return { ...(before ?? UNKNOWN), away: true };
	return {
		at: now,
		away: false,
		load: figures.get("load") ?? null,
		processors: figures.get("processors") ?? null,
		memory: usedShare(figures.get("MemAvailable"), figures.get("MemTotal")),
		disk: usedShare(figures.get("diskFree"), figures.get("diskTotal")),
	};
}

function usedShare(free: number | undefined, total: number | undefined): number | null {
	if (free === undefined || total === undefined || total <= 0) return null;
	return Math.min(1, Math.max(0, Math.round((1 - free / total) * 1000) / 1000));
}
