// One tick: what the engine is told, and what its answer does to the store, all in the transaction that ends the tick.

import {
	type EpochMs,
	epochNow,
	type JobImplementation,
	NO_TIME,
	type PiRoamPrincipal,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { CodeStore } from "./code-store.server.ts";
import { mergeRuleIn } from "./code-sync.ts";
import type { Task, TickInput, TickOutput } from "./engine/shapes.ts";
import { askEngine, cloneOf, engineSettings } from "./engine-call.ts";
import { type EngineFailure, shownWarning, tickAnswer } from "./engine-kept.ts";
import { engineRun } from "./engine-run.ts";
import { repairOver } from "./folder-setup.ts";
import { Tick } from "./jobs.ts";
import { crashed } from "./rows.ts";
import { isTask, nextRun } from "./schedule.ts";
import { noteScore } from "./score-note.ts";
import { printedIn } from "./setup-card.ts";
import { forgetItem, halt, haltedRow, NONE, putQuestion, retire, takeBack } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { FactoryLine, ItemLine, LoopLine, LoopRunLine, RepositoryLine, TakenStepLine } from "./tables.ts";
import { type After, applied, type Before, type Told } from "./ticks.ts";

type Run = JobImplementation<
	{ factory: At["factory"]; name: string; loop: Task; byHand: boolean },
	EngineFailure | { kind: "answered"; answer: string; told: { sessions: string[]; questions: string[] } },
	undefined,
	PiRoamPrincipal
>;

/** What a tick ends with: its repository and its loop, both still there. */
type Ending = {
	readonly at: At;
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
		const { factory, input: asSet, ...rest } = told;
		const code = await (await ctx.get(CodeStore, {})).repositoryOf({ factory: at.factory }, ctx);
		const merge = mergeRuleIn(asSet.repository, asSet.settings.merge, code);
		const input = { ...asSet, settings: { ...asSet.settings, merge } };
		const said = await askEngine(reach, factory, async (use, go) => JSON.stringify(await use.tick(go, input)), ctx);
		return said.kind === "failed" ? said : { ...said, told: rest.told };
	};
	const finish: Run["finish"] = async (outcome, own) => {
		const { loop: name, byHand, ...at } = outcome.args;
		parts.pulse.beat();
		const repository = await own.get(parts.rows.repositories, at);
		const loop = await own.get(parts.rows.loops, { factory: at.factory, loop: name });
		const line = await own.get(parts.rows.loopRuns, { ...at, loop: name });
		if (repository === undefined || loop === undefined || line === undefined) return;
		const ending = { at, loop, run: line, repository, byHand, now: epochNow() };
		const said = outcome.kind === "done" ? outcome.result : crashed(outcome.error);
		if (said.kind === "failed") return failed(parts, own, ending, said);
		await answered(parts, own, ending, tickAnswer(said.answer), said.told);
	};
	return self.job(Tick, { run, finish });
}

/** What the engine is told for one tick, and which rows that uses up; `undefined`: the repository is gone. */
async function toTell(
	{ rows }: Parts,
	tx: Tx,
	{ loop, ...at }: At & { readonly loop: Task },
	byHand: boolean,
): Promise<{ factory: FactoryLine; input: TickInput; told: { sessions: string[]; questions: string[] } } | undefined> {
	const factory = await tx.get(rows.factories, { factory: at.factory });
	const repository = await tx.get(rows.repositories, at);
	if (factory === undefined || repository === undefined) return undefined;
	const on = (await rows.loopsOf(tx, at.factory))
		.filter((each) => each.on)
		.map((each) => each.loop)
		.filter(isTask);
	const answers = (await rows.questionsAt(tx, at)).filter((each) => each.loop === loop && each.answer !== "");
	const ended = (await rows.sessionsAt(tx, at)).filter((each) => each.task === loop && each.status === "ended");
	const tickets = (await rows.ticketsOf(tx, at.factory)).filter((each) =>
		each.repositories.some((other) => other.toLowerCase() === at.name),
	);
	return {
		factory,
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
			items: (await rows.itemsAt(tx, at)).map(({ item }) => item),
			tickets: tickets.map(({ ticket, title, text }) => ({
				key: `ticket:${ticket}`,
				title,
				text,
				...(ticket === repository.setupRepair ? { unquotable: printedIn(text) } : {}),
			})),
			answers: answers.map(({ key, card, answer }) => ({ key, card, answer })),
			runs: ended.map(engineRun),
		},
	};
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
	const { at, loop, repository, byHand, now } = ending;
	const sessions = await rows.sessionsAt(tx, at);
	const before: Before = {
		repository,
		loop: loop.loop,
		byHand,
		items: await rows.itemsAt(tx, at),
		sessions: sessions.filter(({ status }) => status !== "told" && status !== "halting"),
		questions: await rows.questionsAt(tx, at),
	};
	const after = applied(before, answer, told, now, uuidv7);
	await noteScore(tx, rows.scores, at, { before, after, told, now });
	// Before the items: they name the cards.
	for (const row of after.withdrawn) await takeBack(parts, tx, row);
	const heard = new Set(told.sessions);
	const halted = new Set(after.halted.map(({ run }) => run));
	const later = sessions.map((row) => {
		if (heard.has(row.run)) return { ...row, status: "told" } as const;
		return halted.has(row.run) ? haltedRow(row) : row;
	});
	await retire(parts, tx, [...later, ...after.starts], after.items);
	for (const key of after.gone) forgetItem(parts, tx, { ...at, key });
	for (const item of after.items) tx.put(rows.items, item);
	await repairOver(parts, tx, at);
	for (const step of stepLines(at, answer.steps, after.items, now)) tx.put(rows.takenSteps, step);
	for (const row of after.halted) halt(parts, tx, row);
	for (const row of after.starts) tx.put(rows.sessions, row);
	for (const row of after.asks) putQuestion(parts, tx, row);
	for (const run of told.sessions) tx.update(rows.sessions, { run }, { status: "told", facts: "", report: "" });
	for (const question of told.questions) tx.delete(rows.questions, { question });
	const warnings = { ...repository.warnings, [loop.loop]: answer.warnings.map(shownWarning) };
	tx.update(rows.repositories, at, { warnings });
	const went = { ...ranAt(loop, now, 0), ...soonFor(loop, after, now), did: [...answer.log], failure: null };
	tx.update(rows.loopRuns, { ...at, loop: loop.loop }, went);
}

/** The steps of one tick as each piece of work's history keeps them, an agent's with its session. */
function stepLines(
	at: At,
	steps: TickOutput["steps"],
	items: readonly ItemLine[],
	now: EpochMs,
): readonly TakenStepLine[] {
	const known = new Map(items.map((item) => [item.key, item]));
	return steps.flatMap(({ key, from, to, when, only, by, note }, order) => {
		const item = known.get(key);
		if (item === undefined) return [];
		const worked = from === "reviewing" ? item.review : item.building;
		const session = by === "agent" ? worked : NONE;
		return [{ ...at, key, at: now, order, from, to, when, only, by, note, session }];
	});
}

/** The coding loop looks again at once when a ticket was written while it looked. */
function soonFor({ loop, on }: LoopLine, { hasNews }: After, now: EpochMs): { readonly nextRunAt?: EpochMs } {
	return hasNews && on && loop === "code" ? { nextRunAt: now } : {};
}

/** A loop's times once it ended at `now`. */
function ranAt({ on, everyMinutes }: LoopLine, now: EpochMs, failures: number) {
	return {
		running: false,
		lastRunAt: now,
		nextRunAt: on ? nextRun(now, everyMinutes, failures) : NO_TIME,
		failures,
	};
}
