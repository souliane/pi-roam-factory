// What the store's jobs and methods share: its tables with the few ways they are read, its beat, the way to the machine
// and the engine, and the handles of its jobs. Rows are read before anything is written in a transaction: a read there
// sees what was committed, not what the transaction is about to write.

import {
	and,
	type Context,
	type EpochMs,
	epochNow,
	eq,
	inArray,
	type JobDefinition,
	type JobHandle,
	type PiRoamPrincipal,
	query,
	type SessionId,
	type StoreSelf,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { all } from "../shared/all.ts";
import { Pulse } from "../shared/pulse.ts";
import { AdviceRows } from "./advice.ts";
import type { FactoryId } from "./contract.ts";
import { EngineInUse, type Reach } from "./engine-call.ts";
import { INSTRUCTIONS } from "./instructions.generated.ts";
import { Items } from "./item-tables.ts";
import type * as jobs from "./jobs.ts";
import { Looks } from "./schedule.ts";
import { Scores } from "./score-tables.ts";
import { SessionSkills, SkillWaits } from "./skill-tables.ts";
import * as tables from "./tables.ts";
import { ofFactory, ofWork, type Work } from "./whose.ts";

/** One repository of one factory. */
export type At = { readonly factory: FactoryId; readonly name: string };

/** How a store starts the job `J`. */
export type HandleOf<J> = J extends JobDefinition<infer A, infer R, infer S> ? JobHandle<A, R, S> : never;

/** The store's jobs, by what they do. */
export type Handles = {
	advise: HandleOf<typeof jobs.Advise>;
	tick: HandleOf<typeof jobs.Tick>;
	check: HandleOf<typeof jobs.Check>;
	find: HandleOf<typeof jobs.Find>;
	work: HandleOf<typeof jobs.Work>;
	hear: HandleOf<typeof jobs.Hear>;
	forgetPictures: HandleOf<typeof jobs.ForgetPictures>;
	question: HandleOf<typeof jobs.Question>;
	withdraw: HandleOf<typeof jobs.Withdraw>;
	archive: HandleOf<typeof jobs.Archive>;
	remove: HandleOf<typeof jobs.Remove>;
};

export type Rows = ReturnType<typeof openRows>;

/** What everything in the store works with. */
export type Parts = {
	readonly self: StoreSelf<PiRoamPrincipal>;
	readonly rows: Rows;
	readonly pulse: Pulse;
	/** What may still look at GitHub without being asked to. */
	readonly looks: Looks;
	/** By `loopKey`: what GitHub showed a loop just before it last looked, since the server started. */
	readonly shown: Map<string, unknown>;
	readonly reach: Reach;
	/** Since when this store is served: since Pi started, or since the plugin was loaded anew. */
	readonly since: EpochMs;
	/** Filled while the store is put together: a job starts another only once it runs. */
	readonly jobs: Handles;
	readonly tx: <T>(fn: (tx: Tx) => Promise<T>, ctx: Context) => Promise<T>;
};

/** The parts of the store that `self` serves; for its factory only. */
export function openParts(self: StoreSelf<PiRoamPrincipal>): Parts {
	const runtime = self.registry(ServerRuntime);
	const machines = self.registry(MachineConnections);
	const engine = self.registry(EngineInUse);
	return {
		self,
		rows: openRows(self),
		pulse: new Pulse(),
		looks: new Looks(),
		shown: new Map(),
		reach: { host: () => runtime.value.host, keep: () => machines.value, engine: () => engine.value },
		since: epochNow(),
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: `serveStore` fills it before anything runs.
		jobs: {} as Handles,
		tx: (fn, ctx) => self.tx(fn, ctx),
	};
}

/**
 * The skills the agents of one piece of work were given, the oldest first (by_work). Not those of a task without an
 * instruction, as 0.0.2 had one: there is no step to tell them under.
 */
export function givenAt(work: Work) {
	const tasks = Object.keys(INSTRUCTIONS);
	const its = query(SessionSkills).where((row) => and(ofWork(work)(row), inArray<string>(row.task, tasks)));
	return its.orderBy((row) => row.at);
}

/** The tables, and the few ways they are read. */
function openRows(self: StoreSelf<PiRoamPrincipal>) {
	const opened = openTables(self);
	return { ...opened, ...everyRow(opened), ...rowsOfOne(opened), ...rowsAtOne(opened), ...sessionRows(opened) };
}

type Opened = ReturnType<typeof openTables>;

function openTables(self: StoreSelf<PiRoamPrincipal>) {
	return {
		advice: self.table(AdviceRows),
		factories: self.table(tables.Factories),
		loops: self.table(tables.Loops),
		repositories: self.table(tables.Repositories),
		loopRuns: self.table(tables.LoopRuns),
		tickets: self.table(tables.Tickets),
		items: self.table(Items),
		sessions: self.table(tables.Sessions),
		questions: self.table(tables.Questions),
		takenSteps: self.table(tables.TakenSteps),
		scores: self.table(Scores),
		sessionSkills: self.table(SessionSkills),
		skillWaits: self.table(SkillWaits),
	};
}

function everyRow({ factories, loops, repositories, loopRuns, items, sessions, skillWaits }: Opened) {
	return {
		everySession: (tx: Tx) => all(tx.rows(sessions, query(tables.Sessions))),
		everySkillWait: (tx: Tx) => all(tx.rows(skillWaits, query(SkillWaits))),
		everyFactory: (tx: Tx) => all(tx.rows(factories, query(tables.Factories))),
		everyLoop: (tx: Tx) => all(tx.rows(loops, query(tables.Loops))),
		everyRepository: (tx: Tx) => all(tx.rows(repositories, query(tables.Repositories))),
		everyLoopRun: (tx: Tx) => all(tx.rows(loopRuns, query(tables.LoopRuns))),
		everyItem: (tx: Tx) => all(tx.rows(items, query(Items))),
	};
}

/** The rows of one factory. */
function rowsOfOne({ loops, repositories, loopRuns, tickets, questions }: Opened) {
	return {
		questionsOf: (tx: Tx, factory: FactoryId) =>
			all(tx.rows(questions, query(tables.Questions).where(ofFactory(factory)))),
		loopsOf: (tx: Tx, factory: FactoryId) => all(tx.rows(loops, query(tables.Loops).where(ofFactory(factory)))),
		hasLoopOn: async (tx: Tx, factory: FactoryId) =>
			(await all(tx.rows(loops, query(tables.Loops).where(ofFactory(factory))))).some(({ on }) => on),
		repositoriesOf: (tx: Tx, factory: FactoryId) =>
			all(tx.rows(repositories, query(tables.Repositories).where(ofFactory(factory)))),
		loopRunsOf: (tx: Tx, factory: FactoryId) =>
			all(tx.rows(loopRuns, query(tables.LoopRuns).where(ofFactory(factory)))),
		ticketsOf: (tx: Tx, factory: FactoryId) => all(tx.rows(tickets, query(tables.Tickets).where(ofFactory(factory)))),
	};
}

/** The rows of one repository. */
function rowsAtOne({ items, questions, sessions, takenSteps, sessionSkills }: Opened) {
	const at = <Row extends At>(rows: readonly Row[], { name }: At) => rows.filter((row) => row.name === name);
	return {
		itemsAt: (tx: Tx, { factory, name }: At) => {
			const here = query(Items).where((row) => and(eq(row.factory, factory), eq(row.name, name)));
			return all(tx.rows(items, here));
		},
		givenTo: (tx: Tx, work: Work) => all(tx.rows(sessionSkills, givenAt(work))),
		/** The steps of one piece of work, the oldest first. */
		stepsOf: (tx: Tx, work: Work) => all(tx.rows(takenSteps, query(tables.TakenSteps).where(ofWork(work)))),
		questionsAt: async (tx: Tx, place: At) =>
			at(await all(tx.rows(questions, query(tables.Questions).where(ofFactory(place.factory)))), place),
		/** Its sessions, those the engine knows the end of too. */
		sessionsAt: async (tx: Tx, place: At) =>
			at(await all(tx.rows(sessions, query(tables.Sessions).where(ofFactory(place.factory)))), place),
	};
}

function sessionRows({ sessions }: Opened) {
	return {
		sessionsThat: (tx: Tx, status: tables.SessionLine["status"]) => {
			const those = query(tables.Sessions).where((row) => eq(row.status, status));
			return all(tx.rows(sessions, those));
		},
		/** A session's rows: one for each time it was put to work. */
		runsOf: (tx: Tx, session: SessionId) => {
			const its = query(tables.Sessions).where((row) => eq(row.session, session));
			return all(tx.rows(sessions, its));
		},
	};
}
