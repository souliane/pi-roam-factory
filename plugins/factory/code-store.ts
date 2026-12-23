// The store of the repository with a factory's code (`CodeStore`): looks at it once an hour, asks about what is
// new there, and proposes what was changed here. `code-run.ts` does the long work.

import {
	type EpochMs,
	epochNow,
	eq,
	type FacetHost,
	type Implementation,
	NO_TIME,
	type PiRoamPrincipal,
	query,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { all, type CodeParts, openCodeParts } from "./code-parts.ts";
import { type Asking, askAbout, askedOf, askJob, dropAll, unaskJob } from "./code-questions.ts";
import { lookAt, propose } from "./code-run.ts";
import { CodeStore } from "./code-store.server.ts";
import { codeIn, codeOut } from "./code-stored.ts";
import type { CodeSource } from "./code-sync.ts";
import { CodeLook, CodePropose, type CodeSourceLine, CodeSources, type Looked, owedOf } from "./code-tables.ts";
import { heard } from "./code-three.ts";
import { timeOrNull } from "./rows.ts";
import { nextRun } from "./schedule.ts";
import { shippedNow } from "./shipped-news.ts";

const EVERY_MINUTES = 60;

/** How often the clock is looked at, and the pause after a card that could not be raised. */
const CLOCK_MS = 10_000;

/** The branches of what is proposed: none of them may look like work of the engine (`BRANCH_PREFIX`). */
const CODE_BRANCHES = "settings-of-factory/";

const NO_SOURCE = { kind: "failed", text: "No repository is chosen.", retry: false } as const;

/** A repository that was just chosen. */
const NEW: Omit<CodeSourceLine, "factory" | "repository" | "person" | "workspace"> = {
	looking: false,
	look: "",
	proposing: false,
	nextAt: NO_TIME,
	lookedAt: NO_TIME,
	failures: 0,
	head: "",
	url: "",
	isPublic: false,
	there: "",
	said: "",
	failed: [],
	cannot: [],
	asking: 0,
	took: [],
	problems: [],
	failure: null,
	proposed: "",
};

/** Serves `CodeStore` on `facet`. */
export function serveCodeStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(CodeStore, (_params, self) => {
		const parts = openCodeParts(self);
		const jobs = { ask: askJob(parts), unask: unaskJob(parts) };
		const look = lookJob(parts, jobs);
		keepLooking(parts, look);
		return {
			source: self.queries(
				parts.sources,
				{ map: sourceOf },
				{ of: ({ factory }) => query(CodeSources).where((row) => eq(row.factory, factory)) },
			),
			...following(parts, jobs),
			propose: proposing(parts),
			placed: placing(parts),
			shippedNow: shippedNow(parts, jobs),
			repositoryOf: ({ factory }, ctx) =>
				self.tx(async (tx) => (await tx.get(parts.sources, { factory }))?.repository ?? null, ctx),
		};
	});
}

type Members = Implementation<typeof CodeStore>;

/** Which repository is followed. */
function following(parts: CodeParts, jobs: Asking): Pick<Members, "follow" | "forget" | "look"> {
	const { self, sources, shippedTexts, pulse } = parts;
	return {
		follow: async ({ factory, ...chosen }, ctx) => {
			await self.tx(async (tx) => {
				await dropAll(parts, jobs, tx, factory, "repository");
				tx.put(sources, { ...NEW, factory, ...chosen });
			}, ctx);
			pulse.beat();
			return null;
		},
		forget: ({ factory, everything }, ctx) =>
			self.tx(async (tx) => {
				await dropAll(parts, jobs, tx, factory, "repository");
				tx.delete(sources, { factory });
				if (!everything) return null;
				await dropAll(parts, jobs, tx, factory, "shipped");
				tx.deleteWhere(shippedTexts, (row) => eq(row.factory, factory));
				return null;
			}, ctx),
		look: async ({ factory }, ctx) => {
			await self.tx(async (tx) => {
				if ((await tx.get(sources, { factory })) !== undefined)
					tx.update(sources, { factory }, { nextAt: NO_TIME });
			}, ctx);
			pulse.beat();
			return null;
		},
	};
}

function proposing(parts: CodeParts): Members["propose"] {
	const { self, sources } = parts;
	const job = proposeJob(parts);
	return ({ factory }, ctx) =>
		self.tx(async (tx) => {
			const row = await tx.get(sources, { factory });
			if (row === undefined || row.proposing || row.proposed !== "") return null;
			tx.update(sources, { factory }, { proposing: true });
			const { repository } = row;
			const args = { factory, repository, branch: `${CODE_BRANCHES}${uuidv7().slice(-12)}` };
			tx.start(job, args, { key: `${factory} ${repository}` });
			return null;
		}, ctx);
}

function placing(parts: CodeParts): Members["placed"] {
	const { self, sources, asked } = parts;
	return ({ factory, workspace }, ctx) =>
		self.tx(async (tx) => {
			// A question about a new version's text is there without a repository, too.
			const moved = (await askedOf(parts, tx, factory)).filter((row) => row.workspace !== workspace);
			for (const { question } of moved) tx.update(asked, { question }, { workspace });
			const row = await tx.get(sources, { factory });
			if (row !== undefined && row.workspace !== workspace) tx.update(sources, { factory }, { workspace });
			return null;
		}, ctx);
}

/** A repository as a page sees it. */
function sourceOf({ head, url, lookedAt, proposed, ...row }: CodeSourceLine): CodeSource {
	const { repository, looking, took, problems, failure, there, said, asking, cannot, proposing, isPublic } = row;
	return {
		repository,
		looking,
		lookedAt: timeOrNull(lookedAt),
		commit: head === "" ? null : { head, url },
		took,
		problems,
		failure,
		there,
		said,
		owed: owedOf(row),
		asking,
		cannot: [...new Set(cannot.map(({ text }) => text))],
		proposing,
		isPublic,
		proposed: proposed === "" ? null : proposed,
	};
}

/** Starts the looks that are due until the store ends. */
function keepLooking({ self, sources, pulse }: CodeParts, look: ReturnType<typeof lookJob>): void {
	self.onLive(async (ctx) => {
		for (; ; await pulse.next(CLOCK_MS, ctx))
			await self.tx(async (tx) => {
				const now = epochNow();
				for (const { factory, looking, nextAt } of await all(tx.rows(sources, query(CodeSources)))) {
					if (looking || nextAt > now) continue;
					const id = uuidv7();
					// "Look now" during this look sets it back, and then another one follows.
					tx.update(sources, { factory }, { looking: true, look: id, nextAt: nextRun(now, EVERY_MINUTES, 0) });
					tx.start(look, { factory, look: id }, { key: id });
				}
			}, ctx);
	});
}

function lookJob(parts: CodeParts, jobs: Asking) {
	const { self, sources, reach, pulse } = parts;
	return self.job(CodeLook, {
		run: async ({ factory, look }, ctx) => {
			const row = await self.tx((tx) => tx.get(sources, { factory }), ctx);
			return row?.look === look ? lookAt(reach, row, ctx) : NO_SOURCE;
		},
		finish: async (outcome, tx) => {
			const { factory, look } = outcome.args;
			const row = await tx.get(sources, { factory });
			// Somebody chose one meanwhile, perhaps the same one, or none.
			if (row?.look !== look) return;
			const { repository } = row;
			const looked: Looked =
				outcome.kind === "done" ? outcome.result : { kind: "failed", text: "It broke off.", retry: true };
			const now = epochNow();
			const { nextAt, ...after } = afterLook(row, looked, now);
			const next = row.nextAt === NO_TIME ? NO_TIME : nextAt;
			tx.update(sources, { factory }, { looking: false, lookedAt: now, ...after, nextAt: next });
			pulse.beat();
			if (looked.kind === "empty") await dropAll(parts, jobs, tx, factory, "repository");
			if (looked.kind !== "read") return;
			const { person, workspace } = row;
			const { url, asked: changes } = looked;
			await askAbout(parts, jobs, tx, { factory, about: "repository", changes, person, workspace, repository, url });
		},
	});
}

/** What a look changes in its row. */
function afterLook(
	row: CodeSourceLine,
	looked: Looked,
	now: EpochMs,
): Partial<CodeSourceLine> & Pick<CodeSourceLine, "nextAt"> {
	if (looked.kind === "failed") {
		const failures = row.failures + 1;
		const { text, retry } = looked;
		return { failures, failure: { text, at: now, retry }, nextAt: nextRun(now, EVERY_MINUTES, failures) };
	}
	const proposed = looked.over === row.proposed ? "" : row.proposed;
	const well = { failures: 0, failure: null, nextAt: nextRun(now, EVERY_MINUTES, 0), proposed };
	const { head, url, isPublic } = looked;
	if (looked.kind === "wrong") return { ...well, head, url, isPublic, problems: looked.problems };
	if (looked.kind === "empty") return { ...well, head, url, isPublic, problems: [], there: "", cannot: [], asking: 0 };
	const { there, asked, cannot } = looked;
	const read = { ...well, head, url, isPublic, problems: [], there, cannot, asking: asked.length };
	const code = codeIn(there);
	// With nothing to ask, all of it counts as said at once.
	if (asked.length > 0 || code === null) return read;
	return { ...read, said: codeOut(heard(codeIn(row.said), code)), failed: [] };
}

function proposeJob({ self, sources, reach }: CodeParts) {
	return self.job(CodePropose, {
		run: async ({ factory, repository, branch }, ctx) => {
			const row = await self.tx((tx) => tx.get(sources, { factory }), ctx);
			return row?.repository === repository ? propose(reach, row, branch, ctx) : NO_SOURCE;
		},
		finish: async (outcome, tx) => {
			const { factory, repository } = outcome.args;
			// Another one was chosen meanwhile, or none.
			if ((await tx.get(sources, { factory }))?.repository !== repository) return;
			const done = outcome.kind === "done" ? outcome.result : ({ kind: "failed", text: "It broke off." } as const);
			tx.update(
				sources,
				{ factory },
				{
					proposing: false,
					...(done.kind === "opened"
						? { proposed: done.url, failure: null }
						: { failure: { text: done.text, at: epochNow(), retry: false } }),
				},
			);
		},
	});
}
