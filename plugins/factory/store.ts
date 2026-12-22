// The plugin's store (`FactoryStore`), put together: its tables and what everything shares (`store-parts.ts`), its lists
// (`store-reads.ts`), what people change (`store-changes.ts`), its persisted jobs (`jobs.ts`, `*-job.ts`, `*-jobs.ts`), and
// the routine that starts what is due (`store-routine.ts`). Nothing else writes its tables.

import type { FacetHost, Implementation, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { archiveJob, removeJob } from "./end-jobs.ts";
import { lookForReview } from "./look-for-review.ts";
import { checkJob, findJob } from "./look-jobs.ts";
import { FactoryStore } from "./own.server.ts";
import { questionJob, withdrawJob } from "./question-jobs.ts";
import { forgetPicturesJob, keepPictures } from "./review-pictures.ts";
import { SHIPPED } from "./shipped.ts";
import { goOn, hold, unreachable } from "./store-acts.ts";
import { change, factoryChanges, loopChanges, repositoryChanges, ticketChanges } from "./store-changes.ts";
import { openParts, type Parts } from "./store-parts.ts";
import { storeReads } from "./store-reads.ts";
import { keepGoing } from "./store-routine.ts";
import { tickJob } from "./tick-job.ts";
import { workJob } from "./work-job.ts";

/** Serves `FactoryStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(FactoryStore, (_params, self) => {
		const parts = openParts(self);
		Object.assign(parts.jobs, {
			archive: archiveJob(parts),
			check: checkJob(parts),
			find: findJob(parts),
			forgetPictures: forgetPicturesJob(parts),
			question: questionJob(parts),
			remove: removeJob(parts),
			tick: tickJob(parts),
			withdraw: withdrawJob(parts),
			work: workJob(parts),
		} satisfies Parts["jobs"]);
		keepGoing(parts);
		return {
			...storeReads(parts),
			...factoryChanges(parts),
			...loopChanges(parts),
			...repositoryChanges(parts),
			...ticketChanges(parts),
			...sessionMembers(parts),
		};
	});
}

type Members = Implementation<typeof FactoryStore>;

/** What the factory's sessions, and the loops beside it, ask of the store. */
function sessionMembers(
	parts: Parts,
): Pick<Members, "daysKept" | "hold" | "goOn" | "factsOf" | "look" | "keepPictures" | "started" | "report"> {
	const { rows, tx } = parts;
	return {
		daysKept: ({ factory }, ctx) =>
			tx(async (own) => (await own.get(rows.factories, { factory }))?.keepDays ?? SHIPPED.keepDays, ctx),
		hold: ({ factory, why, times }, ctx) =>
			tx(async (own) => hold(parts, own, factory, unreachable(why), times), ctx),
		goOn: ({ factory }, ctx) =>
			change(
				parts,
				factory,
				async (own) => {
					goOn(parts, own, factory);
					return null;
				},
				ctx,
			),
		factsOf: ({ session }, ctx) =>
			tx(async (own) => {
				const runs = await rows.runsOf(own, session);
				return runs.find(({ status }) => status === "working")?.facts ?? null;
			}, ctx),
		look: (asked, ctx) => lookForReview(parts, asked, ctx),
		keepPictures: ({ session, looks }, ctx) => keepPictures(parts, session, looks, ctx),
		started: ({ session }, ctx) => tx(async (own) => (await rows.runsOf(own, session)).length > 0, ctx),
		report: ({ session, report }, ctx) =>
			tx(async (own) => {
				const under = (await rows.runsOf(own, session)).find(({ status }) => status === "working");
				if (under === undefined) return false;
				own.update(rows.sessions, { run: under.run }, { report });
				return true;
			}, ctx),
	};
}
