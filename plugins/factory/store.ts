// The plugin's store (`FactoryStore`), put together: its tables and what everything shares (`store-parts.ts`), its lists
// (`store-reads.ts`), what people change (`store-changes.ts`), its persisted jobs (`jobs.ts`, `*-job.ts`, `*-jobs.ts`), the
// routine that starts what is due (`store-routine.ts`), and the one that sees what is new on GitHub (`watch.ts`). Nothing
// else writes its tables.

import type { FacetHost, Implementation, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { LoopFeeds } from "../loops/contract.server.ts";
import { adviseJob } from "./advice-job.ts";
import { adviceMembers, answers } from "./advice-store.ts";
import { chatMembers } from "./chat-server.ts";
import { archiveJob, removeJob } from "./end-jobs.ts";
import { hearJob } from "./hear-job.ts";
import { lookBackFeed } from "./look-back-server.ts";
import { lookForReview } from "./look-for-review.ts";
import { checkJob, findJob } from "./look-jobs.ts";
import { FactoryStore } from "./own.server.ts";
import { questionJob, withdrawJob } from "./question-jobs.ts";
import { forgetPicturesJob, lookedAt } from "./review-pictures.ts";
import { factoryChanges, loopChanges, repositoryChanges, ticketChanges } from "./store-changes.ts";
import { openParts, type Parts } from "./store-parts.ts";
import { storeReads } from "./store-reads.ts";
import { keepGoing } from "./store-routine.ts";
import { tickJob } from "./tick-job.ts";
import { heldBack } from "./to-post.ts";
import { turnMembers } from "./turn-server.ts";
import { watchGitHub } from "./watch.ts";
import { workJob } from "./work-job.ts";

/** Serves `FactoryStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(FactoryStore, (_params, self) => {
		const parts = openParts(self);
		Object.assign(parts.jobs, {
			advise: adviseJob(parts),
			archive: archiveJob(parts),
			check: checkJob(parts),
			find: findJob(parts),
			forgetPictures: forgetPicturesJob(parts),
			hear: hearJob(parts),
			question: questionJob(parts),
			remove: removeJob(parts),
			tick: tickJob(parts),
			withdraw: withdrawJob(parts),
			work: workJob(parts),
		} satisfies Parts["jobs"]);
		self.contribute(LoopFeeds, lookBackFeed(parts));
		keepGoing(parts);
		watchGitHub(parts);
		return {
			...storeReads(parts),
			...factoryChanges(parts),
			...loopChanges(parts),
			...repositoryChanges(parts),
			...ticketChanges(parts),
			...sessionMembers(parts),
			...adviceMembers(parts),
			...chatMembers(parts),
			...turnMembers(parts),
		};
	});
}

type Members = Implementation<typeof FactoryStore>;

/** What the factory's sessions ask of the store. */
function sessionMembers(
	parts: Parts,
): Pick<Members, "whose" | "factsOf" | "look" | "lookedAt" | "heldBack" | "started" | "report"> {
	const { rows, tx } = parts;
	return {
		whose: ({ factory }, ctx) =>
			tx(async (own) => {
				const row = await own.get(rows.factories, { factory });
				return row === undefined ? null : { person: row.person, workspace: row.workspace };
			}, ctx),
		factsOf: ({ session }, ctx) =>
			tx(async (own) => {
				const runs = await rows.runsOf(own, session);
				return runs.find(({ status }) => status === "working")?.facts ?? null;
			}, ctx),
		look: (asked, ctx) => lookForReview(parts, asked, ctx),
		lookedAt: ({ session, looks }, ctx) => lookedAt(parts, session, looks, ctx),
		heldBack: (texts, ctx) => heldBack(parts, texts, ctx),
		started: ({ session }, ctx) =>
			tx(async (own) => (await rows.runsOf(own, session)).length > 0 || (await answers(parts, own, session)), ctx),
		report: ({ session, report }, ctx) =>
			tx(async (own) => {
				const under = (await rows.runsOf(own, session)).find(({ status }) => status === "working");
				if (under === undefined) return false;
				own.update(rows.sessions, { run: under.run }, { report });
				return true;
			}, ctx),
	};
}
