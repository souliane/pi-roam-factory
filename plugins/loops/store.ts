// The store (`LoopStore`), put together: its tables and what everything shares (`store-parts.ts`), what people change
// (`store-changes.ts`), its persisted jobs (`jobs.ts`, `*-job.ts`), and the routine that starts what is due
// (`store-routine.ts`). Nothing else writes its tables. A restart runs an unfinished job again.

import { eq, type FacetHost, NO_TIME, NO_WORKSPACE, type PiRoamPrincipal, query } from "@earendil-works/pi-roam/v1";
import type { Loop } from "./contract.ts";
import { newsJob } from "./news-job.ts";
import { LoopStore } from "./own.server.ts";
import { runJob } from "./run-job.ts";
import { listChanges, loopChanges, sessionMembers } from "./store-changes.ts";
import { type Handles, openParts } from "./store-parts.ts";
import { keepGoing } from "./store-routine.ts";
import { Lists, type LoopLine, LoopRows } from "./tables.ts";
import { tidyJob } from "./tidy-job.ts";

/** Serves `LoopStore` on `facet`. */
export function serveLoopStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(LoopStore, (_params, self) => {
		const parts = openParts(self, () => jobs);
		const { lists, loops } = parts.rows;
		const jobs: Handles = { run: runJob(parts), news: newsJob(parts), tidy: tidyJob(parts) };
		keepGoing(parts);
		const seen = { map: shown };
		return {
			loops: self.queries(loops, seen, {
				of: ({ list }) => query(LoopRows).where((row) => eq(row.list, list)),
			}),
			here: self.queries(loops, seen, {
				of: ({ workspace }) => query(LoopRows).where((row) => eq(row.workspace, workspace)),
			}),
			keepDays: self.queries(
				lists,
				{ map: ({ keepDays }) => keepDays },
				{ of: ({ list }) => query(Lists).where((row) => eq(row.list, list)) },
			),
			...listChanges(parts),
			...loopChanges(parts),
			...sessionMembers(parts),
		};
	});
}

/** A loop as people see it. */
function shown(row: LoopLine): Loop {
	const { loop, name, on, when, instruction, run, session, results } = row;
	return {
		loop,
		name,
		on,
		when,
		instruction,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: stored as the wire checked it; a column only names no bounds.
		location: row.location as Loop["location"],
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: stored as the wire checked it, too.
		model: row.model as Loop["model"],
		running: run !== "",
		waits: row.waits,
		session: session === NO_WORKSPACE ? null : session,
		lastRunAt: row.lastRunAt === NO_TIME ? null : row.lastRunAt,
		nextRunAt: row.nextRunAt === NO_TIME ? null : row.nextRunAt,
		failure: row.failure ?? row.leftover,
		results: results.map(({ at, title, document }) => ({ at, title, document })),
	};
}
