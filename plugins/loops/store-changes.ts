// What people change: lists, their loops and what is set for them, each in one transaction, after which the routine looks at
// once; and what a session hands in.

import {
	type Context,
	type EpochMs,
	epochNow,
	eq,
	type Implementation,
	NO_TIME,
	query,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { all } from "../shared/all.ts";
import { none } from "../shared/none.ts";
import type { LoopId } from "./contract.ts";
import type { LoopStore } from "./own.server.ts";
import { keyOf, type Parts } from "./store-parts.ts";
import { start } from "./store-routine.ts";
import { type LoopLine, LoopRows, type RunLine } from "./tables.ts";
import { nextTime } from "./times.ts";

type Members = Implementation<typeof LoopStore>;

/** How long a new list keeps the sessions of its runs. */
const KEEP_DAYS = 3;

/** Does `fn` in one transaction, then lets the routine look at once. */
function changing({ tx, pulse }: Parts) {
	return async (fn: (tx: Tx) => Promise<unknown>, ctx: Context): Promise<null> => {
		try {
			await tx(fn, ctx);
			return null;
		} finally {
			pulse.beat();
		}
	};
}

/** The lists. */
export function listChanges(parts: Parts): Pick<Members, "make" | "allOff" | "forget" | "placed"> {
	const { rows } = parts;
	const change = changing(parts);
	return {
		make: ({ list, workspace }, ctx) =>
			change(async (tx) => tx.put(rows.lists, { list, workspace, keepDays: KEEP_DAYS }), ctx),
		allOff: ({ workspace, but }, ctx) =>
			change(async (tx) => {
				const there = query(LoopRows).where((row) => eq(row.workspace, workspace));
				for (const line of await all(tx.rows(rows.loops, there)))
					if (!but.includes(line.loop)) setOn(parts, tx, line, false);
			}, ctx),
		forget: ({ list }, ctx) =>
			change(async (tx) => {
				for (const line of await rows.loopsOf(tx, list)) await drop(parts, tx, line);
				tx.delete(rows.lists, { list });
			}, ctx),
		placed: ({ list, workspace }, ctx) =>
			change(async (tx) => {
				if ((await tx.get(rows.lists, { list }))?.workspace === workspace) return;
				tx.update(rows.lists, { list }, { workspace });
				for (const line of await rows.loopsOf(tx, list)) tx.update(rows.loops, keyOf(line), { workspace });
			}, ctx),
	};
}

/** The loops in a list. */
export function loopChanges(parts: Parts): Pick<Members, "add" | "change" | "switch" | "run" | "remove"> {
	const { rows } = parts;
	const change = changing(parts);
	return {
		add: async ({ location, loop = newId(), ...given }, ctx) => {
			const line = { ...given, ...NEW_LOOP, loop, location: location ?? null };
			const nextRunAt = given.on ? firstTime(given.when) : NO_TIME;
			await change(async (tx) => {
				const isThere = (await rows.everyLoop(tx)).some((each) => each.loop === loop);
				if (!isThere) tx.put(rows.loops, { ...line, nextRunAt });
			}, ctx);
			return { loop };
		},
		change: ({ list, loop, ...set }, ctx) =>
			change(async (tx) => {
				const line = await rows.loopThere(tx, list, loop);
				const moved = set.when === undefined || !line.on ? {} : { nextRunAt: nextTime(set.when, epochNow()) };
				tx.update(rows.loops, { list, loop }, { ...set, ...moved });
			}, ctx),
		switch: ({ list, loop, on }, ctx) =>
			change(async (tx) => setOn(parts, tx, await rows.loopThere(tx, list, loop), on), ctx),
		run: ({ list, loop }, ctx) =>
			change(async (tx) => {
				const line = await rows.loopThere(tx, list, loop);
				if (line.run === "") start(parts, tx, line, epochNow());
			}, ctx),
		remove: ({ list, loop }, ctx) =>
			change(async (tx) => {
				const all = await rows.everyLoop(tx);
				const line = all.find((each) => each.loop === loop && (list === undefined || each.list === list));
				if (line !== undefined) await drop(parts, tx, line);
			}, ctx),
	};
}

/** What a session of a loop asks and hands in. */
export function sessionMembers({ rows, tx }: Parts): Pick<Members, "started" | "handIn"> {
	return {
		started: ({ session }, ctx) => tx(async (own) => (await rows.runIn(own, session)) !== undefined, ctx),
		handIn: ({ session, result, offer, asks }, ctx) =>
			tx(async (own) => {
				const row = await rows.runIn(own, session);
				if (row?.status !== "working") return false;
				own.update(rows.runs, { run: row.run }, { result, offer, asks });
				return true;
			}, ctx),
	};
}

/** A loop that never ran. */
const NEW_LOOP = {
	run: "",
	waits: false,
	session: none(),
	lastRunAt: NO_TIME,
	failure: null,
	leftover: null,
	results: [],
	failures: 0,
} satisfies Partial<LoopLine>;

function newId(): LoopId {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: this is where a loop's id comes from.
	return uuidv7() as LoopId;
}

function setOn({ rows }: Parts, tx: Tx, line: LoopLine, on: boolean): void {
	if (line.on !== on) tx.update(rows.loops, keyOf(line), { on, nextRunAt: on ? firstTime(line.when) : NO_TIME });
}

/** When a loop runs first after it was switched on: at its next time of day, or at once. */
function firstTime(when: LoopLine["when"]): EpochMs {
	const now = epochNow();
	return when.kind === "every" ? now : nextTime(when, now);
}

/** Takes a loop away; its run is stopped, as is work on an answer, and what is left of its runs is cleaned up. */
async function drop({ rows, jobs }: Parts, tx: Tx, { list, loop }: LoopLine): Promise<void> {
	const isAtWork = ({ status }: RunLine) => status === "working" || status === "overdue";
	for (const each of await rows.runsLeft(tx, list))
		if (each.loop === loop && isAtWork(each)) tx.update(rows.runs, { run: each.run }, { status: "halted" });
	tx.delete(rows.loops, { list, loop });
	tx.start(jobs().tidy, { list }, { key: list });
}
