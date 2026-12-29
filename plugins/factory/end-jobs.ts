// The end of a session: out of the lists once its agent is done, deleted for good the days people chose after its work is
// over. Both are tried until they worked, and what fails shows on the repository meanwhile.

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
import { pauseAfter } from "../shared/pause-after.ts";
import { archiveSession, isOpen, listedOf, removeSession } from "../shared/session-end.ts";
import { isAtRest } from "../shared/session-watch.ts";
import { agentDoneIn, isAtWork, isDone, isDue } from "./endings.ts";
import { wordsOf } from "./engine-call.ts";
import { Archive, Remove } from "./jobs.ts";
import { endWaits } from "./model-wait.ts";
import { wantsAnotherCheck } from "./schedule.ts";
import { checkAgain, NONE, sayOn } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { SessionLine } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;

/** How long what finished work left on the machine waits for the next tick when none is due. */
const LEFTOVER_MS = 30 * 60_000;

/** How often a session that can't go yet is looked at again. */
const LOOK_AGAIN_MS = 2000;

/** How long nobody must have been in a session that somebody had open, or brought back, before it goes. */
const LEFT_MS = 10 * 60_000;

/** The job that takes a session out of the lists. */
export function archiveJob(parts: Parts) {
	const { self, rows } = parts;
	return self.job(Archive, {
		run: async ({ session }, ctx) => {
			const isWanted = (runs: readonly SessionLine[]) => !runs.some(isAtWork);
			const act = putAway(parts, session);
			return { done: await untilDone(parts, { session, what: "put away", isWanted, act }, ctx) };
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
			// An issue opened again while the machine was off: its session is needed once more.
			const isWanted = (runs: readonly SessionLine[]) => runs.every(({ over }) => over !== NO_TIME);
			const act = async (own: Own) => {
				await removeSession(reach.host(), reach.keep(), worked, own);
				return true;
			};
			const { session } = worked;
			return { done: await untilDone(parts, { session, what: "deleted", isWanted, act }, ctx) };
		},
		// The rows go last: until then the session is one of ours, which may write no ticket.
		finish: async (outcome, tx) => {
			if (outcome.kind === "failed" || !outcome.result.done) return;
			const { session } = outcome.args;
			tx.deleteWhere(rows.advice, (row) => eq(row.session, session));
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

/**
 * One look at `session` after the other: takes it out of the lists once nobody is in it and nothing in it works, else
 * answers `false`.
 */
function putAway(parts: Parts, session: SessionId): Act {
	let freeSince: EpochMs | undefined;
	let wasOpen = false;
	return async (ctx) => {
		const host = parts.reach.host();
		if ((await listedOf(host, [session], ctx)).has(session)) {
			const isHeld = await isOpen(host, session, ctx);
			wasOpen ||= isHeld;
			if (isHeld || !(await isAtRest(host, session, ctx))) {
				freeSince = undefined;
				return false;
			}
			freeSince ??= epochNow();
			if (await isTooSoon(parts, { session, freeSince, wasOpen }, ctx)) return false;
		}
		await archiveSession(host, session, ctx);
		return true;
	};
}

/** A session that nobody is in and where nothing works. */
type Free = { readonly session: SessionId; readonly freeSince: EpochMs; readonly wasOpen: boolean };

/**
 * Whether it stays a while yet: the page of somebody who had it open may only be away for a moment, and a person who
 * brought one back may still be on their way into it. Of one from before the start of Pi nobody knows whether it was open,
 * and on a slow machine its page takes long to be back.
 */
async function isTooSoon({ rows, tx, since }: Parts, { session, freeSince, wasOpen }: Free, ctx: Own) {
	const runs = await tx((own) => rows.runsOf(own, session), ctx);
	const mayComeBack = wasOpen || runs.some(({ archived, madeAt }) => archived || madeAt < since);
	return mayComeBack && epochNow() - freeSince < LEFT_MS;
}

/** Does something to a session; `false`: not yet. */
type Act = (ctx: Own) => Promise<boolean>;

/** What a job does to a session until it worked. */
type Ending = {
	readonly session: SessionId;
	/** What could not be done, when it fails. */
	readonly what: string;
	/** Whether it is still to be done, by the session's rows. */
	readonly isWanted: (runs: readonly SessionLine[]) => boolean;
	readonly act: Act;
};

/** Does `act` until it is done, as long as it is wanted; answers whether it was done. */
async function untilDone(parts: Parts, { session, what, isWanted, act }: Ending, ctx: Own): Promise<boolean> {
	const { rows, tx } = parts;
	const wanted = () => tx(async (own) => isWanted(await rows.runsOf(own, session)), ctx);
	for (let failed = 0; await wanted(); ) {
		try {
			const done = await act(ctx);
			// Also at the first try: the failure may have been said before the server was started again.
			if (done || failed > 0) await tx((own) => warn(parts, own, session, undefined), ctx);
			if (done) return true;
			await sleep(LOOK_AGAIN_MS, ctx);
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			failed += 1;
			const text = `A finished session could not be ${what}: ${wordsOf(error)} It is tried again.`;
			await tx((own) => warn(parts, own, session, text), ctx);
			await sleep(pauseAfter(failed), ctx);
		}
	}
	await tx((own) => warn(parts, own, session, undefined), ctx);
	return false;
}

/**
 * Starts a job for every session whose agent is done and that stands in the lists. One that doesn't is noted as having
 * left them, whoever took it out: brought back, it gets the time a person needs to get into it.
 */
export async function putAwayDone(parts: Parts, ctx: Own): Promise<void> {
	const { rows, jobs, reach, tx } = parts;
	const done = await tx(async (own) => agentDoneIn(await rows.everySession(own)), ctx);
	if (done.length === 0) return;
	const listed = await listedOf(
		reach.host(),
		done.map(({ session }) => session),
		ctx,
	);
	await tx(async (own) => {
		for (const { run, session, archived } of done)
			if (listed.has(session)) own.start(jobs.archive, { session }, { key: session });
			else if (!archived) own.update(rows.sessions, { run }, { archived: true });
	}, ctx);
}

/** Shows `text` on the session's repository, or takes it away. */
async function warn(parts: Parts, tx: Tx, session: SessionId, text: string | undefined): Promise<void> {
	for (const at of await parts.rows.runsOf(tx, session)) await sayOn(parts, tx, at, `session ${session}`, text);
}

/**
 * Checks the repositories once more whose last check failed or warned: what a person repaired goes by itself. Not while
 * GitHub wants to be asked less often.
 */
export async function recheck(parts: Parts, tx: Tx): Promise<void> {
	const { rows, looks } = parts;
	if (looks.isHeld(epochNow())) return;
	const placed = new Set(
		(await rows.everyFactory(tx)).filter(({ location }) => location !== null).map(({ factory }) => factory),
	);
	for (const row of await rows.everyRepository(tx))
		if (placed.has(row.factory) && wantsAnotherCheck(row, epochNow())) checkAgain(parts, tx, row);
}

/**
 * Starts the deletion of the sessions whose days are over, and a tick where finished work left something on the machine, and
 * ends the wait for a model that nobody waits for any more.
 */
export async function cleanUp(parts: Parts, tx: Tx): Promise<void> {
	const now = epochNow();
	await removeDue(parts, tx, now);
	await tellOfLeftovers(parts, tx, now);
	await endWaits(parts, tx, now);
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
