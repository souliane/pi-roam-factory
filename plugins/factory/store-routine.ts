// The store's one routine: every few seconds, and at once after a change, it starts the ticks that are due and the
// sessions that find a free place. A tick marks its repository as running in the transaction that starts it, so no two
// run there at once.

import { type Ctx, epochNow, epochPlus, NO_TIME, type PiRoamPrincipal, type Tx } from "@earendil-works/pi-roam/v1";
import { cleanUp, recheck } from "./end-jobs.ts";
import { machineOf } from "./engine-call.ts";
import { repairKeys } from "./folder-setup.ts";
import { clearTheLook } from "./gone-look.ts";
import type { ItemLine } from "./item-tables.ts";
import { type Full, Patience } from "./room.ts";
import { dueLoops, placeKey, startable } from "./schedule.ts";
import { checkAgain } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { SessionLine } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;

/** How often the clock is looked at, and how often what is finished. */
const LOOK_MS = 5000;
const CLEAN_MS = 30_000;
const DAY_MS = 24 * 60 * 60_000;

/** Runs until the store ends. */
export function keepGoing(parts: Parts): void {
	parts.self.onLive(async (ctx) => {
		await parts.tx((tx) => clearTheLook(parts, tx), ctx);
		const patience = new Patience();
		for (let cleaned = NO_TIME; ; await parts.pulse.next(LOOK_MS, ctx)) {
			await parts.tx((tx) => startTicks(parts, tx), ctx);
			const full = patience.held(await fullOnes(parts, ctx), epochNow());
			await parts.tx((tx) => startSessions(parts, tx, full), ctx);
			if (epochNow() < cleaned + CLEAN_MS) continue;
			await parts.tx((tx) => cleanUp(parts, tx), ctx);
			await parts.tx((tx) => recheck(parts, tx), ctx);
			await parts.tx((tx) => checkOnceADay(parts, tx), ctx);
			cleaned = epochNow();
		}
	});
}

/** A machine changes without a word: a firewall that is gone, a service that is new. */
async function checkOnceADay(parts: Parts, tx: Tx): Promise<void> {
	for (const { factory, name, checking, checkedAt } of await parts.rows.everyRepository(tx))
		if (!checking && checkedAt !== NO_TIME && epochPlus(checkedAt, DAY_MS) < epochNow())
			checkAgain(parts, tx, { factory, name });
}

async function startTicks({ rows, jobs, looks }: Parts, tx: Tx): Promise<void> {
	const now = epochNow();
	const dueNow = dueLoops(await rows.everyLoopRun(tx), now, looks.spare(now));
	looks.take(dueNow.length, now);
	for (const due of dueNow) {
		const { factory, name, loop } = due;
		tx.update(rows.loopRuns, { factory, name, loop }, { running: true, wanted: "" });
		tx.start(jobs.tick, due, { key: `${factory} ${name}` });
	}
}

/** Starts the waiting sessions that find a place, and says of every other what it waits for. */
async function startSessions(parts: Parts, tx: Tx, full: ReadonlyMap<string, string>): Promise<void> {
	const { rows, jobs } = parts;
	const waiting = await withoutUnskilled(parts, tx, await rows.sessionsThat(tx, "waiting"));
	if (waiting.length === 0) return;
	const busy = [...(await rows.sessionsThat(tx, "working")), ...(await rows.sessionsThat(tx, "halting"))];
	const working = busy.filter(({ asking }) => !asking).length;
	const factories = await rows.everyFactory(tx);
	const now = epochNow();
	const failing = (await rows.everyRepository(tx)).filter(({ setupUntil }) => setupUntil > now);
	const held = new Map<string, ReadonlySet<string>>();
	for (const each of failing) held.set(placeKey(each), await repairKeys(parts, tx, each));
	const turns = await turnsOf(parts, tx, waiting);
	const starts = startable(waiting, working, factories, await rows.everyLoop(tx), { full, held, turns, now });
	for (const { run, factory, name, key } of starts.now) {
		tx.update(rows.sessions, { run }, { status: "working" });
		tx.update(rows.items, { factory, name, key }, { waits: "" });
		tx.start(jobs.work, { run }, { key: run });
	}
	for (const { row, waits, busy } of starts.later) {
		const { factory, name, key } = row;
		const item = await tx.get(rows.items, { factory, name, key });
		if (item?.waits !== waits || item.busy !== busy) tx.update(rows.items, { factory, name, key }, { waits, busy });
	}
}

/** By session: what a person said about the turn of its work. */
async function turnsOf(
	{ rows }: Parts,
	tx: Tx,
	waiting: readonly SessionLine[],
): Promise<ReadonlyMap<string, ItemLine["turn"]>> {
	const turns = new Map<string, ItemLine["turn"]>();
	for (const { run, factory, name, key } of waiting)
		turns.set(run, (await tx.get(rows.items, { factory, name, key }))?.turn ?? "");
	return turns;
}

/** `waiting` without those whose skills could not be loaded a moment ago: they say so themselves (`skills-ready.ts`). */
async function withoutUnskilled(
	{ rows }: Parts,
	tx: Tx,
	waiting: readonly SessionLine[],
): Promise<readonly SessionLine[]> {
	const held = new Set<string>();
	for (const { run, until } of await rows.everySkillWait(tx)) {
		if (until > epochNow() && waiting.some((row) => row.run === run)) held.add(run);
		else tx.delete(rows.skillWaits, { run });
	}
	return waiting.filter(({ run }) => !held.has(run));
}

/** Why their machine is too full for another session, of the factories with one that waits. */
async function fullOnes({ rows, reach, tx }: Parts, ctx: Own): Promise<ReadonlyMap<string, Full>> {
	const waiting = await tx(async (own) => {
		const ids = new Set((await rows.sessionsThat(own, "waiting")).map(({ factory }) => factory));
		return ids.size === 0 ? [] : (await rows.everyFactory(own)).filter(({ factory }) => ids.has(factory));
	}, ctx);
	const full = new Map<string, Full>();
	for (const row of waiting) {
		// biome-ignore lint/plugin: a machine that can't be asked holds nothing up here; the session's own start says why.
		const machine = await machineOf(reach, row, ctx).catch(() => undefined);
		if (machine === undefined || row.location === null) continue;
		const why = await reach.engine().fullness(machine, row.location.folder, ctx);
		if (why !== undefined) full.set(row.factory, why);
	}
	return full;
}
