// Has another agent answer a question of one at work: a session of its own that reads and changes nothing. Whatever goes
// wrong with it, the question goes to a person. Every step can run again after a restart: what is done is found, never done
// twice.

import { type Ctx, epochNow, epochPlus, type PiRoamPrincipal, reportError } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { fenced } from "../shared/fence/close.ts";
import { none } from "../shared/none.ts";
import { makeSession, tell } from "../shared/session.ts";
import { removeSession } from "../shared/session-end.ts";
import { followed, type WatchDesk } from "../shared/session-watch.ts";
import { AdviceKind, type AdviceLine, settlesIt } from "./advice.ts";
import { adviceBrief, answerFor, HAND_IT_IN } from "./advice-words.ts";
import { ticketTextOf } from "./advice-written.ts";
import { mayBeTold } from "./endings.ts";
import { Advise } from "./jobs.ts";
import { factsOf } from "./session-facts.ts";
import { FACTORY } from "./session-run.ts";
import { NONE } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";

/** Long enough to read; whoever needs more has no plain question. */
const MINUTES = 15;
/** To hand in what it knows already. */
const MINUTES_MORE = 5;
const AGAIN_MS = 5000;

type Own = Ctx<PiRoamPrincipal>;

/** The job that has one question answered. */
export function adviseJob(parts: Parts) {
	const { self, rows, pulse } = parts;
	return self.job(Advise, {
		run: async ({ id }, ctx) => {
			try {
				await advised(parts, id, ctx);
			} catch (error) {
				ctx.abortSignal?.throwIfAborted();
				reportError("souliane.factory: a question could not be looked into", error, ctx);
				// Then a person answers it, and the one that asked hears so.
				await settled(parts, id, ctx);
				await advised(parts, id, ctx);
			}
			return {};
		},
		finish: async ({ args: { id } }, tx) => {
			// The one that asked must not wait for ever, whatever went wrong: its session ends, and its work is tried again.
			if ((await tx.get(rows.advice, { id }))?.told === false) tx.update(rows.advice, { id }, { told: true });
			pulse.beat();
		},
	});
}

type Asked = {
	readonly line: AdviceLine;
	readonly run: SessionLine;
	readonly factory: FactoryLine;
	readonly task: Task;
	/** Its repository isn't known to be private. */
	readonly isPublic: boolean;
};
type Task = Readonly<Record<string, unknown>>;

async function advised(parts: Parts, id: string, ctx: Own): Promise<void> {
	const { reach, rows, tx } = parts;
	const asked = await tx((own) => read(parts, own, id), ctx);
	if (asked === undefined) return;
	if (asked.line.status === "open") {
		await answeredBy(parts, asked, ctx);
		await settled(parts, id, ctx);
	}
	const now = await tx((own) => own.get(rows.advice, { id }), ctx);
	if (now === undefined) return;
	if (!now.told) {
		if (await isAtWork(parts, now.run, ctx)) await tell(now.session, answerFor(now), id, FACTORY, ctx);
		// Only now: a session that waits for nothing any more counts as done.
		await tx(async (own) => own.update(rows.advice, { id }, { told: true }), ctx);
	}
	const { person, workspace, location } = asked.factory;
	if (now.adviser === NONE || location === null) return;
	const worked = { session: now.adviser, person, workspace, machine: location.machine };
	await removeSession(reach.host(), reach.keep(), worked, ctx);
}

/** What came of an open question: an answer that may be taken as it is, or it is a person's. */
async function settled({ rows, tx }: Parts, id: string, ctx: Own): Promise<void> {
	await tx(async (own) => {
		const row = await own.get(rows.advice, { id });
		if (row?.status !== "open") return;
		own.update(rows.advice, { id }, { status: settlesIt(row.advice) ? "answered" : "person" });
	}, ctx);
}

/** Runs the session that answers, until it is over. */
async function answeredBy(parts: Parts, { line, run, factory, task, isPublic }: Asked, ctx: Own): Promise<void> {
	const { rows, reach, tx } = parts;
	const { person, workspace, location, model } = factory;
	const { id } = line;
	let session = line.adviser;
	if (session === NONE) {
		const at = location === null ? null : { machine: location.machine, folder: run.folder };
		const title = `Answer a question about ${run.title}`;
		session = await makeSession(reach.host(), { person, workspace, title, location: at, model, run: id }, ctx);
		await tx(async (own) => own.update(rows.advice, { id }, { adviser: session }), ctx);
	}
	const machine = location?.machine ?? none();
	await fenced({ workspace, session, person, machine, isAlone: isPublic }, ctx);
	const by = { kind: "person", person } as const;
	await (await ctx.get(Things, {})).make(
		{ kind: AdviceKind.name, workspace: session, name: "Answer", input: {}, by, key: `answer ${id}` },
		ctx,
	);
	const { base = "" } = factsOf(run);
	const brief = adviceBrief({ asked: line.asked, name: run.name, folder: run.folder, base, isPublic, facts: task });
	await tell(session, brief, `ask ${id}`, FACTORY, ctx);
	const desk = deskOf(parts, run.run);
	const watched = { session, run: id, from: FACTORY };
	const ended = await followed(reach.host(), desk, { ...watched, minutes: MINUTES }, ctx);
	if (ended !== "finished" || !(await isStillOpen(parts, line, ctx))) return;
	// It may have written its answer down and thought that was all: it hears so once.
	await tell(session, HAND_IT_IN, `hand in ${id}`, FACTORY, ctx);
	await followed(reach.host(), desk, { ...watched, minutes: MINUTES_MORE }, ctx);
}

/** Whether nothing was handed in, and somebody waits for it. */
async function isStillOpen(parts: Parts, { id, run }: AdviceLine, ctx: Own): Promise<boolean> {
	const now = await parts.tx((own) => own.get(parts.rows.advice, { id }), ctx);
	return now?.status === "open" && now.advice === undefined && (await isAtWork(parts, run, ctx));
}

/** It is stopped once nobody waits for it. A model out of reach is tried once more; then a person is asked. */
function deskOf(parts: Parts, run: string): WatchDesk {
	let failed = 0;
	return {
		halted: async (own) => !(await isAtWork(parts, run, own)),
		unreachable: async () => {
			failed += 1;
			return { times: failed > 1 ? Number.POSITIVE_INFINITY : 1, until: epochPlus(epochNow(), AGAIN_MS) };
		},
	};
}

async function isAtWork({ rows, tx }: Parts, run: string, ctx: Own): Promise<boolean> {
	const row = await tx((own) => own.get(rows.sessions, { run }), ctx);
	return row !== undefined && mayBeTold(row);
}

async function read(
	{ rows }: Parts,
	tx: Parameters<Parameters<Parts["tx"]>[0]>[0],
	id: string,
): Promise<Asked | undefined> {
	const line = await tx.get(rows.advice, { id });
	const run = line && (await tx.get(rows.sessions, { run: line.run }));
	const factory = line && (await tx.get(rows.factories, { factory: line.factory }));
	if (line === undefined || run === undefined || factory === undefined) return undefined;
	const { title, body, issues = [] } = factsOf(run);
	const ticket = await ticketTextOf(rows, tx, run);
	const repository = await tx.get(rows.repositories, { factory: line.factory, name: line.name });
	const task = { title, body, issues, ...(ticket === null ? {} : { ticket }) };
	return { line, run, factory, task, isPublic: repository?.public !== false };
}
