// What the store's jobs and methods share: its tables with the few ways they are read, its beat, the way to the machine
// and the engine, and the handles of its jobs. Rows are read before anything is written in a transaction: a read there
// sees what was committed, not what the transaction is about to write.

import {
	and,
	type Context,
	eq,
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
import type { FactoryId } from "./contract.ts";
import { EngineInUse, type Reach } from "./engine-call.ts";
import type * as jobs from "./jobs.ts";
import { Scores } from "./score-tables.ts";
import { SessionSkills, SkillWaits } from "./skill-tables.ts";
import * as tables from "./tables.ts";

/** One repository of one factory. */
export type At = { readonly factory: FactoryId; readonly name: string };

/** How a store starts the job `J`. */
export type HandleOf<J> = J extends JobDefinition<infer A, infer R, infer S> ? JobHandle<A, R, S> : never;

/** The store's jobs, by what they do. */
export type Handles = {
	tick: HandleOf<typeof jobs.Tick>;
	check: HandleOf<typeof jobs.Check>;
	find: HandleOf<typeof jobs.Find>;
	work: HandleOf<typeof jobs.Work>;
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
	readonly reach: Reach;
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
		reach: { host: () => runtime.value.host, keep: () => machines.value, engine: () => engine.value },
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: `serveStore` fills it before anything runs.
		jobs: {} as Handles,
		tx: (fn, ctx) => self.tx(fn, ctx),
	};
}

/** The tables, and the few ways they are read. */
function openRows(self: StoreSelf<PiRoamPrincipal>) {
	const opened = openTables(self);
	return { ...opened, ...everyRow(opened), ...rowsOfOne(opened), ...rowsAtOne(opened), ...sessionRows(opened) };
}

type Opened = ReturnType<typeof openTables>;

function openTables(self: StoreSelf<PiRoamPrincipal>) {
	return {
		factories: self.table(tables.Factories),
		loops: self.table(tables.Loops),
		repositories: self.table(tables.Repositories),
		loopRuns: self.table(tables.LoopRuns),
		tickets: self.table(tables.Tickets),
		items: self.table(tables.Items),
		sessions: self.table(tables.Sessions),
		questions: self.table(tables.Questions),
		takenSteps: self.table(tables.TakenSteps),
		scores: self.table(Scores),
		sessionSkills: self.table(SessionSkills),
		skillWaits: self.table(SkillWaits),
	};
}

function everyRow({ factories, loops, repositories, loopRuns, items, skillWaits }: Opened) {
	return {
		everySkillWait: (tx: Tx) => all(tx.rows(skillWaits, query(SkillWaits))),
		everyFactory: (tx: Tx) => all(tx.rows(factories, query(tables.Factories))),
		everyLoop: (tx: Tx) => all(tx.rows(loops, query(tables.Loops))),
		everyRepository: (tx: Tx) => all(tx.rows(repositories, query(tables.Repositories))),
		everyLoopRun: (tx: Tx) => all(tx.rows(loopRuns, query(tables.LoopRuns))),
		everyItem: (tx: Tx) => all(tx.rows(items, query(tables.Items))),
	};
}

/** The rows of one factory. */
function rowsOfOne({ loops, repositories, loopRuns, tickets }: Opened) {
	return {
		loopsOf: (tx: Tx, factory: FactoryId) => {
			const mine = query(tables.Loops).where((row) => eq(row.factory, factory));
			return all(tx.rows(loops, mine));
		},
		repositoriesOf: (tx: Tx, factory: FactoryId) => {
			const mine = query(tables.Repositories).where((row) => eq(row.factory, factory));
			return all(tx.rows(repositories, mine));
		},
		loopRunsOf: (tx: Tx, factory: FactoryId) => {
			const mine = query(tables.LoopRuns).where((row) => eq(row.factory, factory));
			return all(tx.rows(loopRuns, mine));
		},
		ticketsOf: (tx: Tx, factory: FactoryId) => {
			const mine = query(tables.Tickets).where((row) => eq(row.factory, factory));
			return all(tx.rows(tickets, mine));
		},
	};
}

/** The rows of one repository. */
function rowsAtOne({ items, questions, sessions, takenSteps, sessionSkills }: Opened) {
	return {
		itemsAt: (tx: Tx, { factory, name }: At) => {
			const here = query(tables.Items).where((row) => and(eq(row.factory, factory), eq(row.name, name)));
			return all(tx.rows(items, here));
		},
		/** The steps of one piece of work, the oldest first. */
		givenTo: (tx: Tx, { factory, name, key }: At & { readonly key: string }) =>
			all(
				tx.rows(
					sessionSkills,
					// by_work
					query(SessionSkills)
						.where((row) => and(eq(row.factory, factory), eq(row.name, name), eq(row.key, key)))
						.orderBy((row) => row.at),
				),
			),
		stepsOf: (tx: Tx, { factory, name, key }: At & { readonly key: string }) => {
			const its = query(tables.TakenSteps).where((row) =>
				and(eq(row.factory, factory), eq(row.name, name), eq(row.key, key)),
			);
			return all(tx.rows(takenSteps, its));
		},
		questionsAt: async (tx: Tx, { factory, name }: At) => {
			const mine = query(tables.Questions).where((row) => eq(row.factory, factory));
			return (await all(tx.rows(questions, mine))).filter((row) => row.name === name);
		},
		/** Its sessions, those the engine knows the end of too. */
		sessionsAt: async (tx: Tx, { factory, name }: At) => {
			const mine = query(tables.Sessions).where((row) => eq(row.factory, factory));
			return (await all(tx.rows(sessions, mine))).filter((row) => row.name === name);
		},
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
