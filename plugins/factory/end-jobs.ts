// The end of the sessions whose work is done: out of the lists at once, deleted for good after the days people chose. Both
// are tried until they worked, and what fails shows on the repository meanwhile.

import {
	and,
	type Ctx,
	type EpochMs,
	epochNow,
	eq,
	NO_TIME,
	NO_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	sleep,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { archiveSession, removeSession } from "../shared/session-end.ts";
import { isDone, isDue } from "./endings.ts";
import { wordsOf } from "./engine-call.ts";
import { Archive, Remove } from "./jobs.ts";
import { wantsAnotherCheck } from "./schedule.ts";
import { checkAgain, NONE } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";

type Own = Ctx<PiRoamPrincipal>;

/** How long what finished work left on the machine waits for the next tick when none is due. */
const LEFTOVER_MS = 30 * 60_000;

/** The job that takes a session out of the lists. */
export function archiveJob(parts: Parts) {
	const { self, rows, reach } = parts;
	return self.job(Archive, {
		run: async ({ session }, ctx) => {
			const act = (own: Own) => archiveSession(reach.host(), session, own);
			const done = await untilDone(parts, session, "put away", act, ctx);
			return { done };
		},
		finish: async (outcome, tx) => {
			if (outcome.kind === "failed" || !outcome.result.done) return;
			for (const { run } of await rows.runsOf(tx, outcome.args.session))
				tx.update(rows.sessions, { run }, { archived: true });
		},
	});
}

/** The job that deletes a session for good. */
export function removeJob(parts: Parts) {
	const { self, rows, reach } = parts;
	return self.job(Remove, {
		run: async (worked, ctx) => {
			const act = (own: Own) => removeSession(reach.host(), reach.keep(), worked, own);
			return { done: await untilDone(parts, worked.session, "deleted", act, ctx) };
		},
		// The rows go last: until then the session is one of ours, which may write no ticket.
		finish: async (outcome, tx) => {
			if (outcome.kind === "failed" || !outcome.result.done) return;
			const { session } = outcome.args;
			for (const { run, factory, name } of await rows.runsOf(tx, session)) {
				forgetRun(parts, tx, run);
				await unlink(parts, tx, { factory, name }, session);
			}
		},
	});
}

/** Takes the links to a session off the Board and out of the history. */
async function unlink({ rows }: Parts, tx: Tx, at: At, session: SessionId): Promise<void> {
	for (const { key, building, review } of await rows.itemsAt(tx, at)) {
		if (building === session) tx.update(rows.items, { ...at, key }, { building: NONE });
		if (review === session) tx.update(rows.items, { ...at, key }, { review: NONE });
	}
	tx.updateWhere(
		rows.takenSteps,
		(row) => and(eq(row.factory, at.factory), eq(row.name, at.name), eq(row.session, session)),
		{ session: NONE },
	);
}

/** Does `act` until it worked, as long as the session's work stays over; answers whether it was done. */
async function untilDone(
	parts: Parts,
	session: SessionId,
	what: string,
	act: (ctx: Own) => Promise<void>,
	ctx: Own,
): Promise<boolean> {
	const { rows, tx } = parts;
	// An issue opened again while the machine was off: its session is needed once more.
	const isOver = () => tx(async (own) => (await rows.runsOf(own, session)).every(({ over }) => over !== NO_TIME), ctx);
	for (let failed = 0; await isOver(); failed += 1) {
		try {
			await act(ctx);
			if (failed > 0) await tx((own) => warn(parts, own, session, undefined), ctx);
			return true;
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			const text = `A finished session could not be ${what}: ${wordsOf(error)} It is tried again.`;
			await tx((own) => warn(parts, own, session, text), ctx);
			await sleep(Math.min(2 ** failed, 60) * 60_000, ctx);
		}
	}
	await tx((own) => warn(parts, own, session, undefined), ctx);
	return false;
}

/** Shows `text` on the session's repository, or takes it away. */
async function warn({ rows }: Parts, tx: Tx, session: SessionId, text: string | undefined): Promise<void> {
	for (const { factory, name } of await rows.runsOf(tx, session)) {
		const row = await tx.get(rows.repositories, { factory, name });
		if (row === undefined) continue;
		const { [`session ${session}`]: _before, ...others } = row.warnings;
		const warnings = text === undefined ? others : { ...others, [`session ${session}`]: [{ text }] };
		tx.update(rows.repositories, { factory, name }, { warnings });
	}
}

/** Checks the repositories once more whose last check failed or warned: what a person repaired goes by itself. */
export async function recheck(parts: Parts, tx: Tx): Promise<void> {
	const { rows } = parts;
	const placed = new Set(
		(await rows.everyFactory(tx)).filter(({ location }) => location !== null).map(({ factory }) => factory),
	);
	for (const row of await rows.everyRepository(tx))
		if (placed.has(row.factory) && wantsAnotherCheck(row, epochNow())) checkAgain(parts, tx, row);
}

/** Starts the deletion of the sessions whose days are over, and a tick where finished work left something on the machine. */
export async function cleanUp(parts: Parts, tx: Tx): Promise<void> {
	const now = epochNow();
	await removeDue(parts, tx, now);
	await tellOfLeftovers(parts, tx, now);
}

/** The row of a run goes, and with it why it could not start. */
function forgetRun({ rows }: Parts, tx: Tx, run: string): void {
	tx.delete(rows.sessions, { run });
	tx.delete(rows.skillWaits, { run });
}

async function removeDue(parts: Parts, tx: Tx, now: EpochMs): Promise<void> {
	const { rows, jobs } = parts;
	const days = new Map((await rows.everyFactory(tx)).map(({ factory, keepDays }) => [factory, keepDays]));
	for (const row of await rows.sessionsThat(tx, "told")) {
		const { run, session, person, workspace, machine } = row;
		if (isDue(row, days.get(row.factory), now))
			tx.start(jobs.remove, { session, person, workspace, machine }, { key: session });
		// One that was never made leaves only its row.
		else if (session === NO_WORKSPACE && row.over !== NO_TIME) forgetRun(parts, tx, run);
	}
}

/** Also while every loop is off. */
async function tellOfLeftovers({ rows }: Parts, tx: Tx, now: EpochMs): Promise<void> {
	const left = (await rows.everyItem(tx)).filter((row) => isDone(row) && row.item.leftovers !== null);
	for (const { factory, name } of new Map(left.map((row) => [`${row.factory} ${row.name}`, row])).values()) {
		const key = { factory, name, loop: "code" };
		const run = await tx.get(rows.loopRuns, key);
		if (run?.wanted === "" && run.lastRunAt + LEFTOVER_MS <= now) tx.update(rows.loopRuns, key, { wanted: "told" });
	}
}
