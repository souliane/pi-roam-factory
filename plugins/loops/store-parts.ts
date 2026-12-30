// What the store's jobs and methods share: its tables with the few ways they are read, its beat, the way to the machines,
// and the handles of its jobs. Rows are read before anything is written in a transaction: a read there sees what was
// committed, not what the transaction is about to write.

import {
	and,
	type Context,
	type Ctx,
	eq,
	invalid,
	type JobDefinition,
	type JobHandle,
	type PiRoamPrincipal,
	query,
	type SessionId,
	type StoreSelf,
	sleep,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { all } from "../shared/all.ts";
import { Pulse } from "../shared/pulse.ts";
import type { removeSession } from "../shared/session-end.ts";
import { type LoopFeed, LoopFeeds } from "./contract.server.ts";
import type { LoopId, LoopsId } from "./contract.ts";
import type * as jobs from "./jobs.ts";
import { messages } from "./messages.ts";
import { Lists, type LoopLine, LoopRows, type RunLine, RunRows } from "./tables.ts";

export type Own = Ctx<PiRoamPrincipal>;

type HandleOf<J> = J extends JobDefinition<infer A, infer R, infer S> ? JobHandle<A, R, S> : never;

/** The store's jobs, by what they do. */
export type Handles = {
	run: HandleOf<typeof jobs.Run>;
	card: HandleOf<typeof jobs.Card>;
	tidy: HandleOf<typeof jobs.Tidy>;
};

/** What everything in the store works with. */
export type Parts = {
	readonly self: StoreSelf<PiRoamPrincipal>;
	readonly rows: ReturnType<typeof openRows>;
	readonly pulse: Pulse;
	readonly host: () => ServerRuntime["host"];
	readonly machines: () => Parameters<typeof removeSession>[1];
	readonly feeds: () => readonly LoopFeed[];
	/** A job starts another only once it runs, when all of them are there. */
	readonly jobs: () => Handles;
	readonly tx: <T>(fn: (tx: Tx) => Promise<T>, ctx: Context) => Promise<T>;
};

/** The parts of the store that `self` serves; `jobs` gives its jobs once they are made. */
export function openParts(self: StoreSelf<PiRoamPrincipal>, jobs: () => Handles): Parts {
	const runtime = self.registry(ServerRuntime);
	const machines = self.registry(MachineConnections);
	const feeds = self.registry(LoopFeeds);
	return {
		self,
		rows: openRows(self),
		pulse: new Pulse(),
		host: () => runtime.value.host,
		machines: () => machines.value,
		feeds: () => feeds.value,
		jobs,
		tx: (fn, ctx) => self.tx(fn, ctx),
	};
}

function openRows(self: StoreSelf<PiRoamPrincipal>) {
	const lists = self.table(Lists);
	const loops = self.table(LoopRows);
	const runs = self.table(RunRows);
	return {
		lists,
		loops,
		runs,
		everyLoop: (tx: Tx) => all(tx.rows(loops, query(LoopRows))),
		loopsOf: (tx: Tx, list: LoopsId) => {
			const mine = query(LoopRows).where((row) => eq(row.list, list));
			return all(tx.rows(loops, mine));
		},
		loopThere: async (tx: Tx, list: LoopsId, loop: LoopId): Promise<LoopLine> => {
			const line = await tx.get(loops, { list, loop });
			if (line === undefined)
				throw invalid("args", "souliane.loops: there is no such loop", { message: messages.message("noLoop") });
			return line;
		},
		/** The runs of which something may be left: a list's, or those of every list. */
		runsLeft: (tx: Tx, list?: LoopsId) => {
			const left = query(RunRows).where((row) =>
				list === undefined ? eq(row.left, true) : and(eq(row.left, true), eq(row.list, list)),
			);
			return all(tx.rows(runs, left));
		},
		/** The run of `session`: the one at work there, else its first. */
		runIn: async (tx: Tx, session: SessionId): Promise<RunLine | undefined> => {
			const its = query(RunRows).where((row) => eq(row.session, session));
			const found = await all(tx.rows(runs, its));
			return found.find(({ status }) => status === "working") ?? found[0];
		},
	};
}

/** The key of a loop's row. */
export function keyOf({ list, loop }: Pick<LoopLine, "list" | "loop">) {
	return { list, loop };
}

/** How often a step that failed is tried before the run counts as failed, and the pause before the second try. */
const TRIES = 3;
const AGAIN_MS = 5000;

/** Runs `step` again when it fails, a few times. */
export async function insisting<T>(step: () => Promise<T>, ctx: Own): Promise<T> {
	for (let failed = 1; ; failed += 1) {
		try {
			return await step();
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			if (failed === TRIES) throw error;
			await sleep(failed * AGAIN_MS, ctx);
		}
	}
}

/** What `error` says. */
export function wordsOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
