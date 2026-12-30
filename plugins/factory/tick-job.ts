// One tick: what the engine is told, and what its answer does to the store, all in the transaction that ends the tick.

import { posix } from "node:path";
import {
	type EpochMs,
	epochNow,
	epochPlus,
	type JobImplementation,
	NO_TIME,
	type PiRoamPrincipal,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { isInReview } from "./contract.ts";
import { withSigns } from "./engine/marks.ts";
import { type GoesOn, goesOn } from "./engine/next.ts";
import type { RunProgram } from "./engine/run.ts";
import { type CardAnswer, type Loop, loopOf, type TickInput, type TickOutput } from "./engine/shapes.ts";
import { askEngine, cloneOf, type Engine, engineSettings } from "./engine-call.ts";
import { type EngineFailure, shownWarning, tickAnswer } from "./engine-kept.ts";
import { engineRun } from "./engine-run.ts";
import { repairOver } from "./folder-setup.ts";
import { tellOfEdits } from "./hear-job.ts";
import type { ItemLine } from "./item-tables.ts";
import { Tick } from "./jobs.ts";
import { namesHere } from "./names-here.ts";
import { foldersFor, type UnderWay } from "./room.ts";
import { crashed } from "./rows.ts";
import { isShippedLoop, loopKey, nextRun, type Pace, underWayFor } from "./schedule.ts";
import { noteScore } from "./score-note.ts";
import { noteSignIn } from "./sign-in.ts";
import { forgetItem, halt, haltedRow, NONE, putQuestion, retire, takeBack } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import {
	type FactoryLine,
	isAnswered,
	type LoopLine,
	type LoopRunLine,
	type QuestionLine,
	type RepositoryLine,
	type SessionLine,
	type TakenStepLine,
} from "./tables.ts";
import { type After, applied, type Before, type Told } from "./ticks.ts";
import { ticketsFor } from "./to-post.ts";
import { beforeLook } from "./watch.ts";

type Run = JobImplementation<
	{ factory: At["factory"]; name: string; loop: Loop; byHand: boolean },
	EngineFailure | { kind: "answered"; answer: string; told: { sessions: string[]; questions: string[] } },
	undefined,
	PiRoamPrincipal
>;

/** What a tick ends with: its repository and its loop, both still there. */
type Ending = {
	readonly at: At;
	readonly name: Loop;
	readonly loop: LoopLine;
	readonly run: LoopRunLine;
	readonly repository: RepositoryLine;
	readonly byHand: boolean;
	readonly now: EpochMs;
};

/** The job that runs one loop in one repository. */
export function tickJob(parts: Parts) {
	const { self, reach, tx } = parts;
	const run: Run["run"] = async ({ byHand, ...at }, ctx) => {
		const told = await tx((own) => toTell(parts, own, at, byHand), ctx);
		if (told === undefined) return { kind: "failed", text: "This repository is gone.", retry: false };
		const { factory, input, underWay, isPublic } = told;
		const names = isPublic ? { names: await namesHere(parts, factory, ctx) } : {};
		const look = async (engine: Engine, run: RunProgram, machine: MachineHost) => {
			await beforeLook(parts, { engine, run }, at, input);
			const folders = foldersFor(await engine.room(machine, posix.dirname(input.folder), ctx), underWay);
			return JSON.stringify(await engine.tick(run, { ...input, ...names, ...(folders && { folders }) }));
		};
		const said = await askEngine(reach, factory, look, ctx);
		return said.kind === "failed" ? said : { ...said, told: told.told };
	};
	const finish: Run["finish"] = async (outcome, own) => {
		const { loop: name, byHand, ...at } = outcome.args;
		parts.pulse.beat();
		const repository = await own.get(parts.rows.repositories, at);
		const loop = await own.get(parts.rows.loops, { factory: at.factory, loop: name });
		const line = await own.get(parts.rows.loopRuns, { ...at, loop: name });
		if (repository === undefined || loop === undefined || line === undefined) return;
		const ending = { at, name, loop, run: line, repository, byHand, now: epochNow() };
		const said = outcome.kind === "done" ? outcome.result : crashed(outcome.error);
		await noteSignIn(parts, own, repository, said);
		if (said.kind === "failed") return failed(parts, own, ending, said);
		await answered(parts, own, ending, tickAnswer(said.answer), said.told);
	};
	return self.job(Tick, { run, finish });
}

type ToTell = {
	readonly factory: FactoryLine;
	readonly input: TickInput;
	/** Its repository, also while nobody knows yet. */
	readonly isPublic: boolean;
	/** What a new folder has to leave room for on the machine. */
	readonly underWay: UnderWay;
	readonly told: { sessions: string[]; questions: string[] };
};

/** What the engine is told for one tick, and which rows that uses up; `undefined`: the repository is gone. */
async function toTell(
	{ rows }: Parts,
	tx: Tx,
	{ loop, ...at }: At & { readonly loop: Loop },
	byHand: boolean,
): Promise<ToTell | undefined> {
	const factory = await tx.get(rows.factories, { factory: at.factory });
	const repository = await tx.get(rows.repositories, at);
	if (factory === undefined || repository === undefined) return undefined;
	const on = (await rows.loopsOf(tx, at.factory))
		.filter((each) => each.on)
		.map((each) => each.loop)
		.filter(isShippedLoop);
	const answers = (await rows.questionsAt(tx, at)).filter((each) => each.loop === loop && isAnswered(each));
	const sessions = await rows.sessionsAt(tx, at);
	const working = sessions.filter((each) => each.status === "working");
	const ended = sessions.filter((each) => loopOf(each.task) === loop && each.status === "ended");
	const lines = await rows.itemsAt(tx, at);
	const keysWith = (turn: ItemLine["turn"]) => lines.filter((line) => line.turn === turn).map(({ key }) => key);
	const busy = [...(await rows.sessionsThat(tx, "working")), ...(await rows.sessionsThat(tx, "halting"))];
	const work = { waiting: await startingSoon(rows, tx), busy };
	return {
		factory,
		isPublic: repository.public !== false,
		underWay: underWayFor({ factory: at.factory, loop }, await rows.everyFactory(tx), work, epochNow()),
		told: { sessions: ended.map(({ run }) => run), questions: answers.map(({ question }) => question) },
		input: {
			repository: repository.repository,
			folder: cloneOf(factory, repository),
			loop,
			// Off, it hears answers and ends, and begins nothing, unless a person ran it by hand.
			loopIsOn: on.includes(loop) || byHand,
			loopsOn: byHand && !on.includes(loop) ? [...on, loop] : on,
			now: new Date(epochNow()).toISOString(),
			settings: engineSettings(factory, repository),
			items: lines.map(({ item }) => item),
			first: keysWith("first"),
			onHold: keysWith("hold"),
			working: working.map(({ key }) => key),
			asking: working.filter((each) => each.asking).map(({ key }) => key),
			tickets: await ticketsFor(rows, tx, at, repository.setupRepair),
			answers: answers.flatMap(cardAnswer),
			runs: ended.map(engineRun),
		},
	};
}

/** What the engine is told of an answered question. */
function cardAnswer({ key, card, answer, words, status }: QuestionLine): readonly CardAnswer[] {
	if (card === "check") return [];
	const isLate = status === "late";
	return [{ key, card, answer, ...(words === "" ? {} : { words }), ...(isLate ? { isLate } : {}) }];
}

/** The sessions that start once there is room: not those that are off, on hold or held up by their setup. */
async function startingSoon(rows: Parts["rows"], tx: Tx): Promise<readonly SessionLine[]> {
	const soon: SessionLine[] = [];
	for (const row of await rows.sessionsThat(tx, "waiting")) {
		const { factory, name, key } = row;
		const waits = (await tx.get(rows.items, { factory, name, key }))?.waits;
		if (waits !== "off" && waits !== "hold" && waits !== "setup") soon.push(row);
	}
	return soon;
}

/** A tick that came to no answer: nothing of the work changes, and the loop says why. */
function failed({ rows }: Parts, tx: Tx, { at, loop, run, now }: Ending, { text, retry }: EngineFailure): void {
	const failures = retry ? run.failures + 1 : 0;
	tx.update(
		rows.loopRuns,
		{ ...at, loop: loop.loop },
		{ ...ranAt(loop, now, failures), failure: { text, at: now, retry: retry && loop.on } },
	);
}

/** Writes what the engine answered: the list of work, and the start of all it asks for. */
async function answered(parts: Parts, tx: Tx, ending: Ending, answer: TickOutput, told: Told): Promise<void> {
	const { rows } = parts;
	const { at, name, loop, repository, byHand, now } = ending;
	const sessions = await rows.sessionsAt(tx, at);
	const before: Before = {
		repository,
		loop: loop.loop,
		byHand,
		items: await rows.itemsAt(tx, at),
		sessions: sessions.filter(({ status }) => status !== "told" && status !== "halting"),
		questions: await rows.questionsAt(tx, at),
	};
	const after = applied(before, answer, told, uuidv7);
	await noteScore(tx, rows.scores, at, { before, after, told, now });
	// Before the items: they name the cards.
	for (const row of after.withdrawn) await takeBack(parts, tx, row);
	for (const { question } of after.late) tx.update(rows.questions, { question }, { status: "late" });
	const heard = new Set(told.sessions);
	const halted = new Set(after.halted.map(({ run }) => run));
	const later = sessions.map((row) => {
		if (heard.has(row.run)) return { ...row, status: "told" } as const;
		return halted.has(row.run) ? haltedRow(row) : row;
	});
	retire(parts, tx, [...later, ...after.starts], after.items);
	for (const key of after.gone) forgetItem(parts, tx, { ...at, key });
	for (const item of after.items) tx.put(rows.items, item);
	await repairOver(parts, tx, at);
	for (const step of stepLines(at, answer.steps, after.items, now)) tx.put(rows.takenSteps, step);
	for (const row of after.halted) halt(parts, tx, row);
	for (const row of after.starts) tx.put(rows.sessions, row);
	for (const row of after.asks) putQuestion(parts, tx, row);
	for (const run of told.sessions) tx.update(rows.sessions, { run }, { status: "told", facts: "", report: "" });
	tellOfEdits(parts, tx, later, answer.whileAsked);
	for (const question of told.questions) tx.delete(rows.questions, { question });
	const warnings = { ...repository.warnings, [loop.loop]: answer.warnings.map(shownWarning) };
	tx.update(rows.repositories, at, { warnings });
	await wentWell(parts, tx, ending, answer);
	await lookAgain(parts, tx, ending, whatGoesOn(name, answer, told, after));
}

async function wentWell({ rows, shown }: Parts, tx: Tx, { at, loop, now }: Ending, answer: TickOutput): Promise<void> {
	const isQuiet = answer.isQuiet === true && shown.has(loopKey({ ...at, loop: loop.loop }));
	const went = { ...ranAt(loop, now, null, { ...answer, isQuiet }), did: [...answer.log], failure: null };
	tx.update(rows.loopRuns, { ...at, loop: loop.loop }, went);
	if (isQuiet) return;
	// Another loop may have found it quiet before: now something is open.
	const latest = nextRun(now, null);
	for (const run of await rows.loopRunsOf(tx, at.factory))
		if (run.name === at.name && run.nextRunAt > latest)
			tx.update(rows.loopRuns, { ...at, loop: run.loop }, { nextRunAt: latest });
}

/** `goesOn`, and the coding loop hears at once of a ticket that was written while it looked. */
function whatGoesOn(name: Loop, answer: TickOutput, { sessions }: Told, { hasNews }: After): GoesOn {
	const next = goesOn(name, answer, sessions.length);
	return hasNews && name === "code" ? { loops: new Set([...next.loops, name]), inMs: 0 } : next;
}

/** Has the loops that can take work on look again, without waiting for news of GitHub. */
async function lookAgain({ rows }: Parts, tx: Tx, { at, name, now }: Ending, { loops, inMs }: GoesOn): Promise<void> {
	const on = new Set((await rows.loopsOf(tx, at.factory)).filter((each) => each.on).map(({ loop }) => loop));
	const runs = (await rows.loopRunsOf(tx, at.factory)).filter((run) => run.name === at.name);
	for (const { loop, failures, wanted } of runs) {
		// One that pauses after a failure waits for its time; this one has just looked, and well.
		if (!(on.has(loop) && isShippedLoop(loop) && loops.has(loop)) || (failures > 0 && loop !== name)) continue;
		const asked = wanted === "" ? "soon" : wanted;
		tx.update(rows.loopRuns, { ...at, loop }, { nextRunAt: epochPlus(now, inMs), wanted: asked });
	}
}

/** The steps of one tick as each piece of work's history keeps them, an agent's with its session. */
function stepLines(
	at: At,
	steps: TickOutput["steps"],
	items: readonly ItemLine[],
	now: EpochMs,
): readonly TakenStepLine[] {
	const known = new Map(items.map((item) => [item.key, item]));
	return steps.flatMap(({ key, from, to, when, only, by, note, words = "", found }, order) => {
		const item = known.get(key);
		if (item === undefined) return [];
		const worked = isInReview(from) ? item.review : item.building;
		const session = by === "agent" ? worked : NONE;
		return [
			{
				...at,
				key,
				at: now,
				order,
				from,
				to,
				when,
				only,
				by,
				note,
				words,
				session,
				...(found && { found: found.map(withSigns) }),
			},
		];
	});
}

/** A loop's times once it ended at `now`; `failures`: `null` when it went well. */
function ranAt({ on }: LoopLine, now: EpochMs, failures: number | null, pace?: Pace) {
	return {
		running: false,
		lastRunAt: now,
		nextRunAt: on ? nextRun(now, failures, pace) : NO_TIME,
		failures: failures ?? 0,
	};
}
