// The job of one run: its session, then its document, then what the loop's line says about it.

import { type EpochMs, epochNow, epochPlus, NO_TIME, type Tx } from "@earendil-works/pi-roam/v1";
import { pauseAfter } from "../shared/pause-after.ts";
import type { Ended } from "../shared/session-watch.ts";
import { keepResult } from "./document.ts";
import { Run } from "./jobs.ts";
import { type Desk, runLoop } from "./run.ts";
import { insisting, keyOf, type Own, type Parts, wordsOf } from "./store-parts.ts";
import type { LoopLine, RunLine } from "./tables.ts";
import { nextTime } from "./times.ts";

/** How many results a page shows, and a session is given. */
const RESULTS_SHOWN = 3;

/** How a run came to its end; `problem`: what broke, `""` for nothing. */
type End = { readonly ended: Ended; readonly problem: string };

export function runJob(parts: Parts) {
	const { self, rows, pulse, jobs } = parts;
	return self.job(Run, {
		run: ({ run }, ctx) => work(parts, run, ctx),
		finish: async (outcome, tx) => {
			const { run } = outcome.args;
			pulse.beat();
			const row = await tx.get(rows.runs, { run });
			if (row === undefined) return;
			const at = epochNow();
			tx.update(rows.runs, { run }, { status: "over", endedAt: at });
			tx.start(jobs().tidy, { list: row.list }, { key: row.list });
			const line = await tx.get(rows.loops, keyOf(row));
			if (line === undefined || row.status === "halted") return;
			const end: End = outcome.kind === "done" ? outcome.result : { ended: "failed", problem: "it broke off" };
			noteEnd(parts, tx, { row, line, at }, end);
		},
	});
}

/** Runs the session and keeps what it handed in. */
async function work(parts: Parts, run: string, ctx: Own): Promise<End> {
	const { rows, tx } = parts;
	const desk = deskOf(parts, run);
	let ended: Ended = "failed";
	try {
		ended = await insisting(() => runLoop(parts.host(), desk, ctx), ctx);
		await insisting(async () => {
			const row = await tx((own) => own.get(rows.runs, { run }), ctx);
			const kept = row === undefined ? undefined : await keepResult(row, ctx);
			if (kept !== undefined) await tx(async (own) => own.update(rows.runs, { run }, kept), ctx);
		}, ctx);
		return { ended, problem: "" };
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return { ended, problem: wordsOf(error) };
	}
}

/** What `run.ts` asks of the store for run `run`. */
function deskOf({ rows, tx, machines }: Parts, run: string): Desk {
	/** Does `act` to the run's row, if it is still there; answers `gone` else. */
	const withRow = <T>(own: Own, gone: T, act: (tx: Tx, row: RunLine) => T | Promise<T>) =>
		tx(async (at) => {
			const row = await at.get(rows.runs, { run });
			return row === undefined ? gone : act(at, row);
		}, own);
	/** What the last runs of a loop handed in, the newest first. */
	const earlierOf = async (at: Tx, { results }: LoopLine) => {
		const found = await Promise.all(results.map((each) => at.get(rows.runs, { run: each.run })));
		return found.flatMap((row) =>
			row === undefined || row.result === null ? [] : [{ ...row.result, at: new Date(row.endedAt).toISOString() }],
		);
	};
	return {
		machines,
		read: (own) =>
			withRow(own, undefined, async (at, row) => {
				const loop = await at.get(rows.loops, keyOf(row));
				return loop && { run: row, loop, earlier: await earlierOf(at, loop) };
			}),
		made: (session, machine, own) =>
			withRow(own, undefined, async (at, row) => {
				at.update(rows.runs, { run }, { session, machine, remains: "there" });
				if ((await at.get(rows.loops, keyOf(row))) !== undefined) at.update(rows.loops, keyOf(row), { session });
			}),
		halted: (own) => withRow(own, true, (_at, { status }) => status !== "working"),
		asks: (waits, own) =>
			withRow(own, undefined, async (at, row) => {
				const line = await at.get(rows.loops, keyOf(row));
				if (line?.run === run) at.update(rows.loops, keyOf(line), { waits });
			}),
		unreachable: (_why, own) =>
			withRow(own, { times: Number.POSITIVE_INFINITY, until: NO_TIME }, (at, { retries }) => {
				const times = retries + 1;
				at.update(rows.runs, { run }, { retries: times });
				return { times, until: epochPlus(epochNow(), pauseAfter(times)) };
			}),
		// Each loop waits by itself, so there is no pause of all to end.
		reached: () => Promise.resolve(),
	};
}

/** Writes on the loop's line what run `row` brought, or why it brought nothing, and has the person told. */
function noteEnd(
	{ rows, jobs }: Parts,
	tx: Tx,
	{ row, line, at }: { readonly row: RunLine; readonly line: LoopLine; readonly at: EpochMs },
	{ ended, problem }: End,
): void {
	const { run, document, result } = row;
	const overdue = row.status === "overdue";
	const next = { run: "", waits: false, lastRunAt: at, nextRunAt: nextRunOf(line, overdue, at) };
	const tell = (text: string) => tx.start(jobs().news, { run, name: line.name, text }, { key: run });
	const why = whyNothing(row, overdue ? "overdue" : ended, problem);
	if (why === undefined) {
		const brought = { run, at, title: result?.title ?? "", document: document || null };
		const results = [brought, ...line.results].slice(0, RESULTS_SHOWN);
		tx.update(rows.loops, keyOf(row), { ...next, failure: null, failures: 0, results });
		if (brought.document !== null) tell(brought.title);
		return;
	}
	// Who stopped it knows that, so it is no failure to count or to tell.
	const stopped = ended === "stopped" && !overdue;
	const failures = line.failures + (stopped ? 0 : 1);
	tx.update(rows.loops, keyOf(row), { ...next, failure: { text: why, at }, failures });
	// A loop that goes on failing says so on its line only.
	if (!stopped && failures === 1) tell(why);
}

/** From the end of the run: one longer than the minutes between two would never pause. */
function nextRunOf({ on, when, nextRunAt }: LoopLine, overdue: boolean, end: EpochMs): EpochMs {
	return on && when.kind === "every" && !overdue ? nextTime(when, end) : nextRunAt;
}

const HOW_IT_ENDED = {
	finished: "ended without handing in a result",
	failed: "failed",
	stopped: "was stopped by a person",
	overdue: "waited for an answer until the loop's next time came",
} as const;

/** Why a run brought no result; `undefined`: it did. */
function whyNothing(
	{ result, document }: RunLine,
	ended: keyof typeof HOW_IT_ENDED,
	problem: string,
): string | undefined {
	if (result !== null && (result.nothingNew || document !== "")) return undefined;
	if (problem === "") return `Its session ${HOW_IT_ENDED[ended]}.`;
	return result === null ? `It could not run: ${problem}` : `Its result could not be kept: ${problem}`;
}
