// The store's lists as others read them: each a named query over one table, found by its factory.

import { and, eq, query } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import { INSTRUCTIONS } from "./instructions.generated.ts";
import { boardLine, catalogOf, machineOf, pauseOf, settingsOf, takenStep, timeOrNull, warningsOf } from "./rows.ts";
import { Scores } from "./score-tables.ts";
import { SessionSkills } from "./skill-tables.ts";
import type { Parts } from "./store-parts.ts";
import * as tables from "./tables.ts";

type One = { readonly factory: FactoryId };

/** The members of `FactoryStore` that are lists; for its factory only. */
export function storeReads(parts: Parts) {
	return { ...settingsReads(parts), ...boardReads(parts), ...figureReads(parts) };
}

/** What people set, and how the loops went. */
function settingsReads({ self, rows }: Parts) {
	return {
		kept: self.queries(
			rows.factories,
			{ map: (row) => ({ settings: settingsOf(row), catalog: catalogOf(row), pause: pauseOf(row) }) },
			{ one: ({ factory }: One) => query(tables.Factories).where((row) => eq(row.factory, factory)) },
		),
		loops: self.queries(
			rows.loops,
			{
				map: ({ loop, on, everyMinutes, instruction }) => ({
					loop,
					on,
					everyMinutes,
					instruction: instruction === "" ? (INSTRUCTIONS[loop] ?? "") : instruction,
					shipped: instruction === "",
				}),
			},
			{ of: ({ factory }: One) => query(tables.Loops).where((row) => eq(row.factory, factory)) },
		),
		repositories: self.queries(
			rows.repositories,
			{
				map: ({ repository, folder, public: shown, checking, checkedAt, failure, warnings, picturesOnGitHub }) => ({
					repository,
					folder: folder === "" ? null : folder,
					public: shown,
					checking,
					checkedAt: timeOrNull(checkedAt),
					failure,
					warnings: warningsOf({ warnings }),
					machine: machineOf({ warnings }),
					// As the engine decides it (`showsOnGitHub`); a repository nobody looked at yet counts as public.
					picturesOnGitHub: picturesOnGitHub ?? shown === false,
				}),
			},
			{ of: ({ factory }: One) => query(tables.Repositories).where((row) => eq(row.factory, factory)) },
		),
		runs: self.queries(
			rows.loopRuns,
			{
				map: ({ repository, loop, running, lastRunAt, nextRunAt, did, failure }) => ({
					repository,
					loop,
					running,
					lastRunAt: timeOrNull(lastRunAt),
					nextRunAt: timeOrNull(nextRunAt),
					did,
					failure,
				}),
			},
			{ of: ({ factory }: One) => query(tables.LoopRuns).where((row) => eq(row.factory, factory)) },
		),
	};
}

/** The work: tickets, the Board's lines, each line's history. */
function boardReads({ self, rows }: Parts) {
	return {
		tickets: self.queries(
			rows.tickets,
			{ map: ({ factory: _factory, ...ticket }) => ticket },
			{
				of: ({ factory }: One) =>
					query(tables.Tickets)
						.where((row) => eq(row.factory, factory))
						.orderBy((row) => row.ticket, "desc"),
			},
		),
		history: self.queries(
			rows.takenSteps,
			{ map: takenStep },
			{
				// The key: by age, then by place.
				of: ({ factory, name, key }: One & { readonly name: string; readonly key: string }) =>
					query(tables.TakenSteps).where((row) =>
						and(eq(row.factory, factory), eq(row.name, name), eq(row.key, key)),
					),
			},
		),
		given: self.queries(
			rows.sessionSkills,
			{ map: ({ run, task, at, skills }) => ({ run, task, at, skills }) },
			{
				// by_work
				of: ({ factory, name, key }: One & { readonly name: string; readonly key: string }) =>
					query(SessionSkills)
						.where((row) => and(eq(row.factory, factory), eq(row.name, name), eq(row.key, key)))
						.orderBy((row) => row.at),
			},
		),
		board: self.queries(
			rows.items,
			{ map: boardLine },
			{
				// by_since
				of: ({ factory }: One) =>
					query(tables.Items)
						.where((row) => eq(row.factory, factory))
						.orderBy((row) => row.since, "desc"),
			},
		),
		namesOf: self.queries(
			rows.sessions,
			{ map: ({ env }) => env, reads: ["env"] },
			{
				session: ({ session }: { readonly session: tables.SessionLine["session"] }) =>
					query(tables.Sessions).where((row) => eq(row.session, session)),
			},
		),
	};
}

/** The figures over all of it. */
function figureReads({ self, rows }: Parts) {
	return {
		scores: self.queries(
			rows.scores,
			{ map: (line) => line },
			{ of: ({ factory }: One) => query(Scores).where((row) => eq(row.factory, factory)) },
		),
		works: self.queries(
			rows.items,
			{ map: ({ factory, item, waits }) => ({ factory, state: item.state, waits: waits === "" ? null : waits }) },
			{
				all: (_all: Record<never, never>) => query(tables.Items),
				of: ({ factory }: One) => query(tables.Items).where((row) => eq(row.factory, factory)),
			},
		),
		fails: self.queries(
			rows.loopRuns,
			{ map: ({ factory, failure }) => ({ factory, failing: failure !== null }) },
			{ all: (_all: Record<never, never>) => query(tables.LoopRuns) },
		),
	};
}
