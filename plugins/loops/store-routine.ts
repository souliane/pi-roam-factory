// The store's one routine: every few seconds, and at once after a change, it starts what is due. A run is written down in
// the transaction that starts it, together with the loop's next time. So no loop runs twice at once, and times that
// passed while the server was down, or while a run took too long, are made up once.

import { type EpochMs, epochNow, NO_TIME, type Tx, uuidv7 } from "@earendil-works/pi-roam/v1";
import { none } from "../shared/none.ts";
import { newerOf } from "./newer.ts";
import { keyOf, type Parts } from "./store-parts.ts";
import type { LoopLine, RunLine } from "./tables.ts";
import { nextTime } from "./times.ts";

/** How often it looks at the clock. */
const LOOK_MS = 5000;

/** How often it looks for something to clean up when no run ended meanwhile. */
const TIDY_MS = 600_000;

/** Runs until the store ends. */
export function keepGoing(parts: Parts): void {
	const { self, pulse, tx } = parts;
	self.onLive(async (ctx) => {
		await tx((own) => takeNewer(parts, own), ctx);
		for (let tidiedAt = 0; ; await pulse.next(LOOK_MS, ctx)) {
			await tx((own) => startDue(parts, own), ctx);
			if (epochNow() - tidiedAt < TIDY_MS) continue;
			await tx((own) => tidyAll(parts, own), ctx);
			tidiedAt = epochNow();
		}
	});
}

/** Before the first look, so right after an update: the newer ready-made text, where a loop takes it unasked. */
async function takeNewer({ rows }: Parts, tx: Tx): Promise<void> {
	for (const line of await rows.everyLoop(tx)) {
		const newer = newerOf(line.instruction);
		if (newer && !newer.says) tx.update(rows.loops, keyOf(line), { instruction: newer.text });
	}
}

/** Starts every loop whose time has come. One that waits for an answer until then is ended first. */
async function startDue(parts: Parts, tx: Tx): Promise<void> {
	const { rows } = parts;
	const now = epochNow();
	for (const line of await rows.everyLoop(tx)) {
		if (!line.on || line.nextRunAt > now) continue;
		if (line.run === "") start(parts, tx, line, now);
		else if (line.waits && (await tx.get(rows.runs, { run: line.run }))?.status === "working")
			tx.update(rows.runs, { run: line.run }, { status: "overdue" });
	}
}

/** A run that has nothing yet. */
export const NEW_RUN = {
	status: "working",
	session: none(),
	machine: none(),
	retries: 0,
	result: null,
	document: none(),
	written: "",
	endedAt: NO_TIME,
	remains: "gone",
	archivedAt: NO_TIME,
	left: true,
} satisfies Partial<RunLine>;

/** Starts a run of `line`, which has none under way. */
export function start({ rows, jobs }: Parts, tx: Tx, line: LoopLine, now: EpochMs): void {
	const { person, workspace } = line;
	const run = uuidv7();
	tx.put(rows.runs, { ...keyOf(line), ...NEW_RUN, run, person, workspace });
	const nextRunAt = line.on ? nextTime(line.when, now) : NO_TIME;
	tx.update(rows.loops, keyOf(line), { run, waits: false, nextRunAt });
	tx.start(jobs().run, { run }, { key: run });
}

/** Has every list cleaned up after that something is left of. */
async function tidyAll({ rows, jobs }: Parts, tx: Tx): Promise<void> {
	const those = new Set((await rows.runsLeft(tx)).map(({ list }) => list));
	for (const list of those) tx.start(jobs().tidy, { list }, { key: list });
}
