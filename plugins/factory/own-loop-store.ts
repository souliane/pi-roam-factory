// The own loops' store (`OwnLoopStore`): its two tables, and the persisted jobs that do the long work outside
// transactions: a run from its session to its document, the news about it, and the clean-up after older runs. A restart
// runs an unfinished job again.
//
// A routine passes every few seconds, and at once after a change: it starts what is due. A run is written down in the
// transaction that starts it, together with the loop's next time. So no loop runs twice at once, and times that passed
// while the server was down, or while a run took too long, are made up once.

import {
	and,
	type Ctx,
	type EpochMs,
	epochNow,
	eq,
	type FacetHost,
	invalid,
	NO_TIME,
	NO_WORKSPACE,
	type PiRoamPrincipal,
	query,
	reportError,
	sleep,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import type { FactoryId } from "./contract.ts";
import { messages } from "./messages.ts";
import { FactoryStore } from "./own.server.ts";
import { OwnNews, OwnRun, OwnTidy } from "./own-loop-jobs.ts";
import { keepResult, runOwnLoop, tellPerson } from "./own-loop-run.ts";
import { OwnLoopStore } from "./own-loop-store.server.ts";
import { type OwnLoopLine, OwnLoops, type OwnRunLine, OwnRuns } from "./own-loop-tables.ts";
import { type Chore, choresOf, dropResult, whoseIs } from "./own-loop-tidy.ts";
import { nextTime } from "./own-loop-times.ts";
import type { OwnLoop, OwnLoopId } from "./own-loops.ts";
import { Pulse } from "./pulse.ts";
import { archivedAt, archiveSession, removeSession } from "./session-end.ts";
import type { Ended } from "./session-watch.ts";

/** How often the routine looks at the clock. */
const LOOK_MS = 5000;

const MINUTE = 60_000;

/** How often it looks for something to clean up when no run ended meanwhile. */
const TIDY_MS = 10 * MINUTE;

/** How often a step that failed is tried before the run counts as failed. */
const TRIES = 3;

/** How many results a page shows, and a session is given. */
const RESULTS_SHOWN = 3;

/** Serves `OwnLoopStore` on `facet`. */
export function serveOwnLoopStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(OwnLoopStore, (_params, self) => {
		const loops = self.table(OwnLoops);
		const runs = self.table(OwnRuns);
		const factory = self.get(FactoryStore, {});
		const runtime = self.registry(ServerRuntime);
		const machines = self.registry(MachineConnections);
		const pulse = new Pulse();

		const loopsOf = (tx: Tx, factory: FactoryId) =>
			all(
				tx.rows(
					loops,
					query(OwnLoops).where((row) => eq(row.factory, factory)),
				),
			);
		/** The runs of which something may be left. */
		const runsLeft = (tx: Tx, factory: FactoryId) =>
			all(
				tx.rows(
					runs,
					query(OwnRuns).where((row) => and(eq(row.left, true), eq(row.factory, factory))),
				),
			);
		const loopThere = async (tx: Tx, factory: FactoryId, loop: OwnLoopId) => {
			const line = await tx.get(loops, { factory, loop });
			if (line === undefined)
				throw invalid("args", "souliane.factory: there is no such loop", { message: messages.message("noLoop") });
			return line;
		};

		/** What the last runs of `loop` handed in, the newest first. */
		const earlierOf = async (tx: Tx, { results }: OwnLoopLine) => {
			const found = await Promise.all(results.map(({ run }) => tx.get(runs, { run })));
			return found.flatMap((row) =>
				row === undefined || row.result === null
					? []
					: [{ ...row.result, at: new Date(row.endedAt).toISOString() }],
			);
		};

		const ownRun = self.job(OwnRun, {
			run: async ({ run }, ctx) => {
				const now = (own: Ctx<PiRoamPrincipal>) => self.tx((tx) => tx.get(runs, { run }), own);
				const desk = {
					read: (own: Ctx<PiRoamPrincipal>) =>
						self.tx(async (tx) => {
							const row = await tx.get(runs, { run });
							const loop = row === undefined ? undefined : await tx.get(loops, keyOf(row));
							if (row === undefined || loop === undefined) return undefined;
							return { run: row, loop, earlier: await earlierOf(tx, loop) };
						}, own),
					made: (session: OwnRunLine["session"], machine: MachineId, own: Ctx<PiRoamPrincipal>) =>
						self.tx(async (tx) => {
							const row = await tx.get(runs, { run });
							if (row === undefined) return;
							tx.update(runs, { run }, { session, machine, remains: "there" });
							if ((await tx.get(loops, keyOf(row))) !== undefined) tx.update(loops, keyOf(row), { session });
						}, own),
					halted: async (own: Ctx<PiRoamPrincipal>) => (await now(own))?.status !== "working",
					asks: (waits: boolean, own: Ctx<PiRoamPrincipal>) =>
						self.tx(async (tx) => {
							const row = await tx.get(runs, { run });
							const line = row === undefined ? undefined : await tx.get(loops, keyOf(row));
							if (line?.run === run) tx.update(loops, keyOf(line), { waits });
						}, own),
					unreachable: async (why: string, own: Ctx<PiRoamPrincipal>) => {
						const row = await self.tx(async (tx) => {
							const found = await tx.get(runs, { run });
							if (found !== undefined) tx.update(runs, { run }, { retries: found.retries + 1 });
							return found;
						}, own);
						if (row === undefined) return { times: Number.POSITIVE_INFINITY, until: NO_TIME };
						const times = row.retries + 1;
						return { times, until: await factory.hold({ factory: row.factory, why, times }, own) };
					},
					reached: async (own: Ctx<PiRoamPrincipal>) => {
						const row = await now(own);
						if (row !== undefined) await factory.goOn({ factory: row.factory }, own);
					},
				};
				let ended: Ended = "failed";
				try {
					ended = await insisting(() => runOwnLoop(runtime.value.host, desk, ctx), ctx);
					await insisting(async () => {
						const row = await now(ctx);
						const document = row === undefined ? undefined : await keepResult(row, ctx);
						if (document !== undefined) await self.tx(async (tx) => tx.update(runs, { run }, { document }), ctx);
					}, ctx);
					return { ended, problem: "" };
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					return { ended, problem: error instanceof Error ? error.message : String(error) };
				}
			},
			finish: async (outcome, tx) => {
				const { run } = outcome.args;
				pulse.beat();
				const row = await tx.get(runs, { run });
				if (row === undefined) return;
				const at = epochNow();
				tx.update(runs, { run }, { status: "over", endedAt: at });
				tx.start(ownTidy, { factory: row.factory }, { key: row.factory });
				const line = await tx.get(loops, keyOf(row));
				if (line === undefined || row.status === "halted") return;
				const { ended, problem } =
					outcome.kind === "done" ? outcome.result : { ended: "failed" as const, problem: "it broke off" };
				const overdue = row.status === "overdue";
				const why = whyNothing(row, overdue ? "overdue" : ended, problem);
				const next = {
					run: "",
					waits: false,
					lastRunAt: at,
					// From its end: a run longer than the minutes between two would never pause.
					nextRunAt: line.on && line.when.kind === "every" && !overdue ? nextTime(line.when, at) : line.nextRunAt,
				};
				if (why === undefined) {
					const { result, document } = row;
					const brought = {
						run,
						at,
						title: result?.title ?? line.name,
						document: document === "" ? null : document,
					};
					const results = [brought, ...line.results].slice(0, RESULTS_SHOWN);
					tx.update(loops, keyOf(row), { ...next, failure: null, failures: 0, results });
					if (document !== "") tx.start(ownNews, { run, name: line.name, text: brought.title }, { key: run });
					return;
				}
				// Who stopped it knows that, so it is no failure to count or to tell.
				const stopped = ended === "stopped" && !overdue;
				const failures = line.failures + (stopped ? 0 : 1);
				tx.update(loops, keyOf(row), { ...next, failure: { text: why, at }, failures });
				// A loop that goes on failing says so on its line only.
				if (!stopped && failures === 1) tx.start(ownNews, { run, name: line.name, text: why }, { key: run });
			},
		});

		const ownNews = self.job(OwnNews, {
			run: async ({ run, name, text }, ctx) => {
				const row = await self.tx((tx) => tx.get(runs, { run }), ctx);
				if (row === undefined) return {};
				try {
					await insisting(() => tellPerson({ run: row, name, text }, ctx), ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("souliane.factory: nobody could be told about a loop", error, ctx);
				}
				return {};
			},
		});

		const doChore = async ({ kind, run: row }: Chore, ctx: Ctx<PiRoamPrincipal>) => {
			const { run, person, session, workspace, machine, remains } = row;
			const { host } = runtime.value;
			const note = (change: Partial<OwnRunLine>) => self.tx(async (tx) => tx.update(runs, { run }, change), ctx);
			if (kind === "trim") return note({ result: null });
			if (kind === "forget")
				return remains === "kept"
					? note({ left: false, result: null })
					: self.tx(async (tx) => tx.delete(runs, { run }), ctx);
			if (kind === "drop-result") {
				await dropResult(workspace, row.document, ctx);
				return note({ document: "" as OwnRunLine["document"] });
			}
			const whose = await whoseIs(host, row, ctx);
			if (whose !== "ours") return note({ remains: whose === "gone" ? "gone" : "kept" });
			if (kind === "archive") {
				// Written down first: what is found archived later is ours only if we said so.
				await note({ remains: "archiving" });
				try {
					await archiveSession(host, session, ctx);
				} catch (error) {
					await note({ remains: "there" });
					throw error;
				}
				return note({ remains: "archived", archivedAt: (await archivedAt(host, person, session, ctx)) ?? NO_TIME });
			}
			await removeSession(host, machines.value, { session, person, workspace, machine }, ctx);
			return note({ remains: "gone" });
		};

		const ownTidy = self.job(OwnTidy, {
			run: async ({ factory }, ctx) => {
				const days = await (await ctx.get(FactoryStore, {})).daysKept({ factory }, ctx);
				const chores = await self.tx(
					async (tx) => choresOf(await runsLeft(tx, factory), await loopsOf(tx, factory), days, epochNow()),
					ctx,
				);
				const failed: { loop: OwnLoopId; text: string }[] = [];
				for (const chore of chores) {
					try {
						await doChore(chore, ctx);
					} catch (error) {
						ctx.abortSignal?.throwIfAborted();
						const why = error instanceof Error ? error.message : String(error);
						failed.push({ loop: chore.run.loop, text: `An older run could not be cleaned up: ${why}` });
					}
				}
				return { failed };
			},
			finish: async (outcome, tx) => {
				if (outcome.kind !== "done") return;
				const { factory } = outcome.args;
				const at = epochNow();
				for (const { loop, leftover } of await loopsOf(tx, factory)) {
					const text = outcome.result.failed.find((each) => each.loop === loop)?.text;
					if (text === leftover?.text) continue;
					tx.update(loops, { factory, loop }, { leftover: text === undefined ? null : { text, at } });
				}
			},
		});

		/** Starts a run of `line`, which has none under way. */
		const start = (tx: Tx, line: OwnLoopLine, now: EpochMs) => {
			const { factory, loop, person, workspace } = line;
			const run = uuidv7();
			tx.put(runs, {
				run,
				factory,
				loop,
				person,
				workspace,
				status: "working",
				session: NO_WORKSPACE as OwnRunLine["session"],
				machine: "" as MachineId,
				retries: 0,
				result: null,
				document: "" as OwnRunLine["document"],
				endedAt: NO_TIME,
				remains: "gone",
				archivedAt: NO_TIME,
				left: true,
			});
			tx.update(
				loops,
				{ factory, loop },
				{ run, waits: false, nextRunAt: line.on ? nextTime(line.when, now) : NO_TIME },
			);
			tx.start(ownRun, { run }, { key: run });
		};

		/** Starts every loop whose time has come. One that waits for an answer until then is ended first. */
		const pass = (ctx: Ctx<PiRoamPrincipal>) =>
			self.tx(async (tx) => {
				const now = epochNow();
				for (const line of await all(tx.rows(loops, query(OwnLoops)))) {
					if (!line.on || line.nextRunAt > now) continue;
					if (line.run === "") start(tx, line, now);
					else if (line.waits && (await tx.get(runs, { run: line.run }))?.status === "working")
						tx.update(runs, { run: line.run }, { status: "overdue" });
				}
			}, ctx);

		/** Has every factory cleaned up that something is left of. */
		const tidyAll = (ctx: Ctx<PiRoamPrincipal>) =>
			self.tx(async (tx) => {
				const left = query(OwnRuns).where((row) => eq(row.left, true));
				const factories = new Set((await all(tx.rows(runs, left))).map(({ factory }) => factory));
				for (const factory of factories) tx.start(ownTidy, { factory }, { key: factory });
			}, ctx);

		self.onLive(async (ctx) => {
			for (let tidiedAt = 0; ; await pulse.next(LOOK_MS, ctx)) {
				await pass(ctx);
				if (epochNow() - tidiedAt < TIDY_MS) continue;
				await tidyAll(ctx);
				tidiedAt = epochNow();
			}
		});

		const change = <T>(fn: (tx: Tx) => Promise<T>, ctx: Ctx<PiRoamPrincipal>) =>
			self.tx(fn, ctx).finally(() => pulse.beat());

		const setOn = (tx: Tx, line: OwnLoopLine, on: boolean) => {
			if (line.on !== on) tx.update(loops, keyOf(line), { on, nextRunAt: on ? firstTime(line.when) : NO_TIME });
		};

		/** Takes a loop away; its run is stopped, and what is left of its runs is cleaned up. */
		const drop = (tx: Tx, { factory, loop, run }: OwnLoopLine) => {
			if (run !== "") tx.update(runs, { run }, { status: "halted" });
			tx.delete(loops, { factory, loop });
			tx.start(ownTidy, { factory }, { key: factory });
		};

		return {
			loops: self.queries(
				loops,
				{ map: shown },
				{ of: ({ factory }) => query(OwnLoops).where((row) => eq(row.factory, factory)) },
			),
			add: ({ factory, workspace, person, name, when, instruction, location, model, on }, ctx) =>
				change(async (tx) => {
					const loop = uuidv7() as OwnLoopId;
					tx.put(loops, {
						factory,
						loop,
						workspace,
						person,
						name,
						on,
						when,
						instruction,
						location: location ?? null,
						model,
						nextRunAt: on ? firstTime(when) : NO_TIME,
						run: "",
						waits: false,
						session: NO_WORKSPACE as OwnLoopLine["session"],
						lastRunAt: NO_TIME,
						failure: null,
						leftover: null,
						results: [],
						failures: 0,
					});
					return { loop };
				}, ctx),
			change: ({ factory, loop, ...set }, ctx) =>
				change(async (tx) => {
					const line = await loopThere(tx, factory, loop);
					const moved = set.when === undefined || !line.on ? {} : { nextRunAt: nextTime(set.when, epochNow()) };
					tx.update(loops, { factory, loop }, { ...set, ...moved });
					return null;
				}, ctx),
			switch: ({ factory, loop, on }, ctx) =>
				change(async (tx) => {
					setOn(tx, await loopThere(tx, factory, loop), on);
					return null;
				}, ctx),
			allOff: ({ factory }, ctx) =>
				change(async (tx) => {
					for (const line of await loopsOf(tx, factory)) setOn(tx, line, false);
					return null;
				}, ctx),
			run: ({ factory, loop }, ctx) =>
				change(async (tx) => {
					const line = await loopThere(tx, factory, loop);
					if (line.run === "") start(tx, line, epochNow());
					return null;
				}, ctx),
			remove: ({ factory, loop }, ctx) =>
				change(async (tx) => {
					const line = await tx.get(loops, { factory, loop });
					if (line !== undefined) drop(tx, line);
					return null;
				}, ctx),
			forget: ({ factory }, ctx) =>
				change(async (tx) => {
					for (const line of await loopsOf(tx, factory)) drop(tx, line);
					return null;
				}, ctx),
			placed: ({ factory, workspace }, ctx) =>
				self.tx(async (tx) => {
					for (const line of await loopsOf(tx, factory))
						if (line.workspace !== workspace) tx.update(loops, keyOf(line), { workspace });
					return null;
				}, ctx),
			started: ({ session }, ctx) => self.tx(async (tx) => (await runIn(tx, session)) !== undefined, ctx),
			handIn: ({ session, result }, ctx) =>
				self.tx(async (tx) => {
					const row = await runIn(tx, session);
					if (row?.status !== "working") return false;
					tx.update(runs, { run: row.run }, { result });
					return true;
				}, ctx),
		};

		async function runIn(tx: Tx, session: OwnRunLine["session"]): Promise<OwnRunLine | undefined> {
			const [row] = await all(
				tx.rows(
					runs,
					query(OwnRuns).where((each) => eq(each.session, session)),
				),
			);
			return row;
		}
	});
}

function keyOf({ factory, loop }: Pick<OwnLoopLine, "factory" | "loop">) {
	return { factory, loop };
}

/** When a loop runs first after it was switched on: at its next time of day, or at once. */
function firstTime(when: OwnLoopLine["when"]): EpochMs {
	const now = epochNow();
	return when.kind === "every" ? now : nextTime(when, now);
}

/** Why a run brought no result; `undefined`: it did. */
function whyNothing({ result, document }: OwnRunLine, ended: Ended | "overdue", problem: string): string | undefined {
	if (result !== null && (result.nothingNew || document !== "")) return undefined;
	if (problem !== "")
		return result === null ? `It could not run: ${problem}` : `Its result could not be kept: ${problem}`;
	const how = {
		finished: "ended without handing in a result",
		failed: "failed",
		stopped: "was stopped by a person",
		overdue: "waited for an answer until the loop's next time came",
	};
	return `Its session ${how[ended]}.`;
}

/** A loop as people see it. */
function shown(row: OwnLoopLine): OwnLoop {
	const { loop, name, on, when, instruction, location, model, run, session, results } = row;
	return {
		loop,
		name,
		on,
		when,
		instruction,
		location: location as OwnLoop["location"],
		model: model as OwnLoop["model"],
		running: run !== "",
		waits: row.waits,
		session: session === NO_WORKSPACE ? null : session,
		lastRunAt: row.lastRunAt === NO_TIME ? null : row.lastRunAt,
		nextRunAt: row.nextRunAt === NO_TIME ? null : row.nextRunAt,
		failure: row.failure ?? row.leftover,
		results: results.map(({ at, title, document }) => ({ at, title, document })),
	};
}

/** Runs `step` again when it fails, a few times. */
async function insisting<T>(step: () => Promise<T>, ctx: Ctx<PiRoamPrincipal>): Promise<T> {
	for (let failed = 1; ; failed += 1) {
		try {
			return await step();
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			if (failed === TRIES) throw error;
			await sleep(failed * LOOK_MS, ctx);
		}
	}
}

/** Every row of `rows`. */
async function all<T>(rows: AsyncIterable<T>): Promise<T[]> {
	const list: T[] = [];
	for await (const row of rows) list.push(row);
	return list;
}
