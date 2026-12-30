// One session's work, from its place among the agents to its end: what `session-run.ts` needs of the store, and what the
// end does to the rows.

import {
	type Ctx,
	epochNow,
	NO_TIME,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	sleep,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { wasTold } from "../shared/session-told.ts";
import { type Ended, letGo } from "../shared/session-watch.ts";
import { isAdvised } from "./advice-store.ts";
import { placeOf } from "./endings.ts";
import { judges, loopOf } from "./engine/shapes.ts";
import { wordsOf } from "./engine-call.ts";
import { folderReady } from "./folder-setup.ts";
import { INSTRUCTIONS } from "./instructions.generated.ts";
import { Work } from "./jobs.ts";
import { modelNow, modelThere } from "./model-wait.ts";
import { whyNoSession } from "./no-session.ts";
import { crashed, settingsOf } from "./rows.ts";
import { isShippedTask } from "./schedule.ts";
import { type Asked, type Desk, FACTORY, runSession } from "./session-run.ts";
import { skillsReady } from "./skills-ready.ts";
import { stepsOf } from "./step-members.ts";
import { StepStore } from "./step-store.server.ts";
import { inEffect, STEPS } from "./steps.ts";
import { goOn, hold, NONE, retire, tellSoon, unreachable } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { SessionLine } from "./tables.ts";
import { ticketOf } from "./ticks.ts";

/** How often a session that was made but can't be told or followed is tried before the engine hears that it failed. */
const TRIES = 3;

/** The pause between two of these tries, and between two looks at whether a pause is over. */
const AGAIN_MS = 5000;

type Own = Ctx<PiRoamPrincipal>;

/** The job that runs one session. */
export function workJob(parts: Parts) {
	return parts.self.job(Work, {
		run: async ({ run }, ctx) => {
			const end = await toItsEnd(parts, run, ctx);
			if (end.ended !== "finished") await letGoOf(parts, run, ctx);
			return end;
		},
		finish: async (outcome, tx) => {
			parts.pulse.beat();
			const row = await tx.get(parts.rows.sessions, { run: outcome.args.run });
			const end = outcome.kind === "done" ? outcome.result : broken(crashed(outcome.error).text);
			if (row?.status === "working") await ended(parts, tx, row, end);
			// Its folder isn't ready: one that waits again was put back, and one that ended is to be repaired first.
			else if (row !== undefined && row.status !== "waiting" && row.status !== "ended")
				await stopped(parts, tx, row);
		},
	});
}

/** Runs a session until it ended or failed too often. */
async function toItsEnd(parts: Parts, run: string, ctx: Own): Promise<End> {
	const row = await parts.tx((tx) => tx.get(parts.rows.sessions, { run }), ctx);
	if (row !== undefined && !isShippedTask(row.task)) return STOPPED;
	const desk = deskOf(parts, run);
	for (let failed = 0; ; await sleep(failed * AGAIN_MS, ctx)) {
		const tried = await once(parts, run, desk, ctx);
		if (tried.kind === "ended") return tried.end;
		failed = tried.wasMade ? failed + 1 : 0;
		if (failed === TRIES) return broken(tried.why);
	}
}

/** Lets go of a session that didn't finish: it does nothing more, and asks nobody anything. */
async function letGoOf(parts: Parts, run: string, ctx: Own): Promise<void> {
	const row = await parts.tx((tx) => tx.get(parts.rows.sessions, { run }), ctx);
	// One that waits again is started once more.
	if (row === undefined || row.session === NONE || row.status === "waiting") return;
	await letGo(parts.reach.host(), row.session, ctx);
}

/** How a session ended, and what went wrong with it; `""`: nothing. */
type End = { readonly ended: Ended; readonly problem: string };

const STOPPED: End = { ended: "stopped", problem: "" };

/** How one try to run a session went. `wasMade`: false for one that could not even be made, which is no agent's failed try. */
type Tried =
	| { readonly kind: "ended"; readonly end: End }
	| { readonly kind: "failed"; readonly wasMade: boolean; readonly why: string };

async function once(parts: Parts, run: string, desk: Desk, ctx: Own): Promise<Tried> {
	try {
		if (!((await hasModel(parts, desk, ctx)) && (await folderReady(parts, run, ctx))))
			return { kind: "ended", end: STOPPED };
		const asked = await desk.read(ctx);
		const session = asked?.row.session ?? NONE;
		const isTold = session !== NONE && (await wasTold(session, FACTORY.plugin, ctx));
		// What an agent was told stands: one that builds keeps the skills it began with.
		if (asked !== undefined && !isTold) await skillsReady(parts, asked, ctx);
		return { kind: "ended", end: { ended: await runSession(parts.reach.host(), desk, isTold, ctx), problem: "" } };
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		reportError("souliane.factory: a session could not be run", error, ctx);
		// Not even made: all waits, and says why.
		const wasMade = !(await notMade(parts, run, whyNoSession(error), ctx));
		return { kind: "failed", wasMade, why: wordsOf(error) };
	}
}

/** Waits until a session that isn't made yet has a model; false: its work is no longer wanted. */
async function hasModel(parts: Parts, desk: Desk, ctx: Own): Promise<boolean> {
	const asked = await desk.read(ctx);
	return asked?.row.session !== NONE || (await modelThere(parts, desk, ctx)) !== undefined;
}

function broken(problem: string): End {
	return { ended: "failed", problem };
}

/** A session that nobody wants the result of has stopped. */
async function stopped(parts: Parts, tx: Tx, row: SessionLine): Promise<void> {
	const { rows } = parts;
	const { run, factory, name, task } = row;
	const told = { status: "told", facts: "", report: "", asking: false } as const;
	tx.update(rows.sessions, { run }, told);
	const others = (await rows.sessionsAt(tx, { factory, name })).filter((each) => each.run !== run);
	retire(parts, tx, [...others, { ...row, ...told }], await rows.itemsAt(tx, { factory, name }));
	// Its folder can go now: the next tick sees to it.
	await tellSoon(parts, tx, { factory, name }, loopOf(task));
}

/** A session came to its end, which the engine hears next. */
export async function ended(
	parts: Parts,
	tx: Tx,
	{ run, factory, name, key, task }: SessionLine,
	{ ended, problem }: End,
): Promise<void> {
	const { rows } = parts;
	tx.update(rows.sessions, { run }, { status: "ended", ended, asking: false });
	tx.update(rows.items, { factory, name, key }, { waits: "" });
	await tellSoon(parts, tx, { factory, name }, loopOf(task));
	if (problem === "") return;
	const failure = { text: `A session could not be run: ${problem}`, at: epochNow(), retry: true };
	tx.update(rows.loopRuns, { factory, name, loop: loopOf(task) }, { failure });
}

/** What `session-run.ts` asks of the store for session `run`. */
function deskOf(parts: Parts, run: string): Desk {
	const { rows, pulse } = parts;
	/** Does `act` to the session's row, if it is still there; answers `gone` else. */
	const withRow = <T>(own: Own, gone: T, act: (tx: Tx, row: SessionLine) => T | Promise<T>) =>
		parts.tx(async (tx) => {
			const row = await tx.get(rows.sessions, { run });
			return row === undefined ? gone : act(tx, row);
		}, own);
	const read: Desk["read"] = async (own) => {
		const found = await parts.tx((tx) => asked(parts, tx, run), own);
		return found && { ...found, step: await stepOf(found, own) };
	};
	const halted: Desk["halted"] = (own) => withRow(own, true, (_tx, { status }) => status !== "working");
	return {
		read,
		halted,
		awaits: (own) => withRow(own, false, (tx, row) => isAdvised(parts, tx, row)),
		chosen: (own) => modelNow({ read }, own),
		model: (own) => modelThere(parts, { read, halted }, own),
		made: (session, own) => withRow(own, undefined, (tx, row) => made(parts, tx, row, session)),
		asks: async (asking, own) => {
			await withRow(own, undefined, (tx, { factory, name, key }) => {
				tx.update(rows.sessions, { run }, { asking });
				tx.update(rows.items, { factory, name, key }, { waits: asking ? "answer" : "" });
			});
			pulse.beat();
		},
		unreachable: (why, own) =>
			withRow(own, { times: Number.POSITIVE_INFINITY, until: NO_TIME }, (tx, { factory, retries }) => {
				const times = retries + 1;
				tx.update(rows.sessions, { run }, { retries: times });
				return { times, until: hold(parts, tx, factory, unreachable(why), times) };
			}),
		reached: async (own) => {
			await withRow(own, undefined, (tx, { factory }) => {
				tx.update(rows.sessions, { run }, { retries: 0 });
				goOn(parts, tx, factory);
			});
			pulse.beat();
		},
	};
}

/** Session `run` with all it needs to start; `undefined`: its repository is gone. */
async function asked({ rows }: Parts, tx: Tx, run: string): Promise<Omit<Asked, "step"> | undefined> {
	const row = await tx.get(rows.sessions, { run });
	if (row === undefined) return undefined;
	const { factory: id, name, task } = row;
	const factory = await tx.get(rows.factories, { factory: id });
	const repository = await tx.get(rows.repositories, { factory: id, name });
	if (factory === undefined || repository === undefined) return undefined;
	const own = (await tx.get(rows.loops, { factory: id, loop: task }))?.instruction ?? "";
	const ticket = ticketOf(row.key);
	const written = ticket === undefined ? undefined : await tx.get(rows.tickets, { factory: id, ticket });
	return {
		row,
		factory,
		repository: repository.repository,
		isPublic: repository.public !== false,
		instruction: own === "" ? shippedFor(task) : own,
		ticket: written === undefined ? null : { title: written.title, text: written.text },
	};
}

function shippedFor(task: string): string {
	const shipped = INSTRUCTIONS[task];
	if (shipped === undefined) throw new Error(`souliane.factory: there is no instruction for ${task}`);
	return shipped;
}

/** What a person set for the step a session does. */
async function stepOf({ factory, row }: Pick<Asked, "factory" | "row">, ctx: Own): Promise<Asked["step"]> {
	const { set } = await ctx.get(StepStore, {});
	const { items } = await set.of.page({ factory: factory.factory }, STEPS.length, ctx);
	return inEffect(stepsOf(items, settingsOf(factory)), row.task);
}

/** Session `session` was made for `row`: noted with all its deletion will need, and on the Board. */
async function made(parts: Parts, tx: Tx, row: SessionLine, session: SessionId): Promise<void> {
	const { rows } = parts;
	const { run, factory, name, key, task } = row;
	const at = placeOf(row, await tx.get(rows.factories, { factory }));
	goOn(parts, tx, factory);
	tx.update(rows.sessions, { run }, { session, ...at, madeAt: epochNow(), retries: 0 });
	tx.update(rows.items, { factory, name, key }, judges(task) ? { review: session } : { building: session });
}

/**
 * Whether session `run` could not even be made: then everything stands still with `why` until its time, or until a person
 * changed what is wrong, and this answers once it is worth another look.
 */
async function notMade(parts: Parts, run: string, why: string, ctx: Own): Promise<boolean> {
	const { rows, tx } = parts;
	const held = await tx(async (own) => {
		const row = await own.get(rows.sessions, { run });
		if (row?.session !== NONE) return false;
		own.update(rows.sessions, { run }, { retries: row.retries + 1 });
		hold(parts, own, row.factory, why, row.retries + 1);
		return true;
	}, ctx);
	if (!held) return false;
	const goesOn = () =>
		tx(async (own) => {
			const row = await own.get(rows.sessions, { run });
			if (row?.status !== "working") return true;
			const factory = await own.get(rows.factories, { factory: row.factory });
			return (factory?.pausedUntil ?? NO_TIME) <= epochNow();
		}, ctx);
	while (!(await goesOn())) await sleep(AGAIN_MS, ctx);
	return true;
}
