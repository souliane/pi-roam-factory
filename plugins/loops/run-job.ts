// The job of one run: its session, then its document, then what the loop's line says about it.

import { type EpochMs, epochNow, epochPlus, NO_TIME, NO_WORKSPACE, type Tx } from "@earendil-works/pi-roam/v1";
import { pauseAfter } from "../shared/pause-after.ts";
import type { Ended } from "../shared/session-watch.ts";
import { LOOP_GONE, toldOf } from "./answer.ts";
import { keepResult } from "./document.ts";
import { type CardArgs, Run } from "./jobs.ts";
import { type Asked, type Desk, lastWords, runLoop } from "./run.ts";
import { insisting, keyOf, type Own, type Parts, wordsOf } from "./store-parts.ts";
import type { LoopLine, RunLine, Told } from "./tables.ts";
import { nextTime } from "./times.ts";

/** How many results a page shows, and a session is given. */
const RESULTS_SHOWN = 3;

const NO_OFFER = { suggestions: [], link: "" };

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
			const end: End = outcome.kind === "done" ? outcome.result : { ended: "failed", problem: "it broke off" };
			if (row.wish !== undefined) {
				answerBack(parts, tx, { row, name: row.wish.name, isGone: line === undefined }, end);
				return;
			}
			if (line === undefined || row.status === "halted") return;
			noteEnd(parts, tx, { row, line, at }, end);
		},
	});
}

/** Runs the session and keeps what it handed in. */
async function work(parts: Parts, run: string, ctx: Own): Promise<End> {
	const { rows, tx } = parts;
	let ended: Ended = "failed";
	try {
		const look = async () => materialFor(parts, await deskOf(parts, run, undefined).read(ctx), ctx);
		const material = await insisting(look, ctx);
		if (material === null) {
			await insisting(() => tx((own) => passOver(parts, own, run), ctx), ctx);
			return { ended: "finished", problem: "" };
		}
		const desk = deskOf(parts, run, material);
		ended = await insisting(() => runLoop(parts.host(), desk, ctx), ctx);
		await insisting(async () => {
			const row = await tx((own) => own.get(rows.runs, { run }), ctx);
			if (row?.wish !== undefined && row.result === null) return keepLastWords(parts, row, ended, ctx);
			const kept = row === undefined ? undefined : await keepResult(row, ctx);
			if (kept !== undefined) await tx(async (own) => own.update(rows.runs, { run }, kept), ctx);
		}, ctx);
		return { ended, problem: "" };
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return { ended, problem: wordsOf(error) };
	}
}

/** What a feed gives a run of the loop's own that has no session yet (`LoopFeed.read`). */
async function materialFor({ feeds }: Parts, asked: Asked | undefined, ctx: Own): Promise<string | null | undefined> {
	if (asked?.run.session !== NO_WORKSPACE || asked.run.wish !== undefined) return;
	const { loop, workspace, lastRunAt: since } = asked.loop;
	const given = await Promise.all(feeds().map((feed) => feed.read({ loop, workspace, since }, ctx)));
	return given.find((each) => each !== undefined);
}

/** A run with nothing to do leaves none behind: only its time is noted. */
async function passOver({ rows }: Parts, tx: Tx, run: string): Promise<void> {
	const row = await tx.get(rows.runs, { run });
	const line = row && (await tx.get(rows.loops, keyOf(row)));
	tx.delete(rows.runs, { run });
	if (line?.run !== run) return;
	const at = epochNow();
	tx.update(rows.loops, keyOf(line), { run: "", lastRunAt: at, nextRunAt: nextRunOf(line, false, at) });
}

/** What `run.ts` asks of the store for run `run`; `material`: what a feed gave it. */
function deskOf({ rows, tx, machines }: Parts, run: string, material: string | undefined): Desk {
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
				return loop && { run: row, loop, earlier: await earlierOf(at, loop), material };
			}),
		made: (session, machine, own) =>
			withRow(own, undefined, async (at, row) => {
				at.update(rows.runs, { run }, { session, machine, remains: "there" });
				if (row.wish !== undefined) return;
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
	parts: Parts,
	tx: Tx,
	{ row, line, at }: { readonly row: RunLine; readonly line: LoopLine; readonly at: EpochMs },
	{ ended, problem }: End,
): void {
	const { rows } = parts;
	const { run, document, result } = row;
	const overdue = row.status === "overdue";
	const next = { run: "", waits: false, lastRunAt: at, nextRunAt: nextRunOf(line, overdue, at) };
	const tell = (told: Told) => raise(parts, tx, row, { name: line.name, told, offer: row.offer ?? NO_OFFER });
	const why = whyNothing(row, overdue ? "overdue" : ended, problem);
	if (why === undefined) {
		const brought = { run, at, title: result?.title ?? "", document: document || null };
		const results = [brought, ...line.results].slice(0, RESULTS_SHOWN);
		tx.update(rows.loops, keyOf(row), { ...next, failure: null, failures: 0, results });
		if (brought.document !== null) tell(toldOf(row, undefined));
		return;
	}
	// Who stopped it knows that, so it is no failure to count or to tell.
	const stopped = ended === "stopped" && !overdue;
	const failures = line.failures + (stopped ? 0 : 1);
	tx.update(rows.loops, keyOf(row), { ...next, failure: { text: why, at }, failures });
	tx.update(rows.runs, { run }, { asks: false });
	// A loop that goes on failing says so on its line only.
	if (!stopped && failures === 1) tell(toldOf(row, why));
}

/** Raises the card of a run; `offer`: `null`, it takes no answer. */
function raise(
	{ jobs }: Parts,
	tx: Tx,
	{ run, list, loop, person, workspace, session, machine }: RunLine,
	news: Pick<CardArgs, "name" | "told" | "offer">,
): void {
	tx.start(jobs().card, { run, list, loop, person, workspace, session, machine, ...news }, { key: run });
}

/** What came of an answer, on a card in any case. The loop's line says nothing of it. */
function answerBack(
	parts: Parts,
	tx: Tx,
	{ row, name, isGone }: { readonly row: RunLine; readonly name: string; readonly isGone: boolean },
	{ ended, problem }: End,
): void {
	const isBroken = row.result === null || problem !== "";
	const why = isBroken ? whyNothing(row, ended, problem) : undefined;
	const told = toldOf(row, isGone ? LOOP_GONE : why);
	if (why !== undefined) tx.update(parts.rows.runs, { run: row.run }, { asks: false });
	raise(parts, tx, row, { name, told, offer: isGone ? null : (row.offer ?? NO_OFFER) });
}

/** An agent may forget to hand in: then the card has how its last answer begins. */
async function keepLastWords({ rows, tx }: Parts, row: RunLine, ended: Ended, ctx: Own): Promise<void> {
	const text = ended === "finished" ? await lastWords(row, ctx) : "";
	if (text === "") return;
	const result = { title: `Its session ${HOW_IT_ENDED.finished}. Its last answer:`, text, nothingNew: false };
	await tx(async (own) => own.update(rows.runs, { run: row.run }, { result, asks: false }), ctx);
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
