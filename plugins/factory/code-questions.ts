// The questions which new values count: which are open, each from its card to what its answer does.

import {
	type Ctx,
	epochNow,
	eq,
	equal,
	type PiRoamPrincipal,
	query,
	type RequestId,
	reportError,
	sleep,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { keyOf } from "./code-change.ts";
import { all, type CodeParts } from "./code-parts.ts";
import { ask, type Made, makeTaken, TEXTS_IN } from "./code-run.ts";
import { changesIn, changesOut, codeIn, codeOut } from "./code-stored.ts";
import type { CodeAbout } from "./code-sync.ts";
import { CodeAsk, CodeAsked, type CodeAskedLine, CodeUnask } from "./code-tables.ts";
import { heard } from "./code-three.ts";
import type { FactoryId } from "./contract.ts";
import { outcomeOf, withdraw } from "./question-run.ts";
import type { HandleOf } from "./store-parts.ts";
import { NO_REQUEST } from "./ticks.ts";

/** The pause after a card that could not be raised, twice as long each time, and the longest. */
const AGAIN_MS = 10_000;
const AGAIN_MOST_MS = 3_600_000;

/** The jobs that ask, and ask no more. */
export type Asking = { readonly ask: HandleOf<typeof CodeAsk>; readonly unask: HandleOf<typeof CodeUnask> };

/** A question that isn't asked yet. */
export type ToAsk = Omit<CodeAskedLine, "question" | "request">;

/** The open questions of a factory. */
export async function askedOf({ asked }: CodeParts, tx: Tx, factory: FactoryId): Promise<CodeAskedLine[]> {
	const mine = query(CodeAsked).where((row) => eq(row.factory, factory));
	return (await all(tx.rows(asked, mine))).filter((row) => !isDropped(row));
}

/** Whether nobody wants the answer any more: its row only waits for its job, which may have made the card already. */
function isDropped({ changes }: CodeAskedLine): boolean {
	return changes.length === 0;
}

/** Has `wanted` asked, in place of the question of its kind that is open; one about the same changes stays. */
export async function askAbout(parts: CodeParts, jobs: Asking, tx: Tx, wanted: ToAsk): Promise<void> {
	const open = (await askedOf(parts, tx, wanted.factory)).filter(({ about }) => about === wanted.about);
	const same = open.find(({ changes }) => equal(changes, wanted.changes));
	for (const row of open) if (row !== same) drop(parts, jobs, tx, row);
	if (same === undefined && wanted.changes.length > 0) put(parts, jobs.ask, tx, wanted);
}

/** Asks nothing about `about` any more. */
export async function dropAll(
	parts: CodeParts,
	jobs: Asking,
	tx: Tx,
	factory: FactoryId,
	about: CodeAbout,
): Promise<void> {
	for (const row of await askedOf(parts, tx, factory)) if (row.about === about) drop(parts, jobs, tx, row);
}

function put({ asked }: CodeParts, job: Asking["ask"], tx: Tx, row: ToAsk): void {
	const question = uuidv7();
	tx.put(asked, { ...row, question, request: NO_REQUEST });
	tx.start(job, { question }, { key: question });
}

/** The row goes now, its card in a job. Whether one without a known card has none only its own job finds out. */
function drop({ asked }: CodeParts, jobs: Asking, tx: Tx, { question, request, person }: CodeAskedLine): void {
	if (request === NO_REQUEST) tx.update(asked, { question }, { changes: [] });
	else {
		tx.delete(asked, { question });
		tx.start(jobs.unask, { request, person }, { key: request });
	}
}

/** The job that takes a card back. */
export function unaskJob({ self, reach }: CodeParts) {
	return self.job(CodeUnask, {
		run: async ({ request, person }, ctx) => {
			await withdraw(reach.host(), person, request, ctx);
			return {};
		},
	});
}

/** The job that asks one question. */
export function askJob(parts: CodeParts) {
	const { self, asked } = parts;
	const job = self.job(CodeAsk, {
		run: async ({ question }, ctx) => {
			for (let pause = AGAIN_MS; ; pause = Math.min(pause * 2, AGAIN_MOST_MS))
				try {
					return await askedOnce(parts, question, ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("souliane.factory: a question about the factory's code failed; tried again", error, ctx);
					await sleep(pause, ctx);
				}
		},
		finish: async (outcome, tx) => {
			const { question } = outcome.args;
			const row = await tx.get(asked, { question });
			if (row === undefined) return;
			tx.delete(asked, { question });
			if (isDropped(row)) return;
			// Nobody answered: that is no answer, so it is asked again, on a new card.
			if (outcome.kind === "failed" || outcome.result.took === null) put(parts, job, tx, row);
			else if (row.about === "repository") await answered(parts, tx, row.factory, outcome.result);
			else putAgain(parts, job, tx, row, outcome.result.failed);
		},
	});
	return job;
}

/** Waits for the card's end; answers the keys of the changes to take, `null`: nobody answered. */
async function takenOf(request: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<readonly string[] | null> {
	const settled = await outcomeOf(request, ctx);
	if (settled.kind === "none") return null;
	return settled.kind === "declined" ? [] : answerIn(settled.result);
}

function answerIn(result: unknown): readonly string[] {
	// biome-ignore lint/plugin: an answer comes from outside
	const take = typeof result === "object" && result !== null && "take" in result ? result.take : [];
	return Array.isArray(take) ? take.filter((key) => typeof key === "string") : [];
}

/** A new version's text that could not be taken is asked about again: no look comes back to it. */
function putAgain(parts: CodeParts, job: Asking["ask"], tx: Tx, row: ToAsk, failed: readonly string[]): void {
	const changes = changesOut(changesIn(row.changes).filter((change) => failed.includes(keyOf(change))));
	if (changes.length > 0) put(parts, job, tx, { ...row, changes });
}

type Answered = Omit<Made, "took"> & { readonly took: string[] | null };

/** Asks and does what the answer says. */
async function askedOnce(parts: CodeParts, question: string, ctx: Ctx<PiRoamPrincipal>): Promise<Answered> {
	const { self, asked, reach } = parts;
	const nothing = { took: [], problems: [], failed: [] };
	const read = () => self.tx((tx) => tx.get(asked, { question }), ctx);
	const row = await read();
	if (row === undefined) return nothing;
	const request = await ask(row, ctx);
	const isAsked = await self.tx(async (tx) => {
		const now = await tx.get(asked, { question });
		if (now === undefined || isDropped(now)) return false;
		tx.update(asked, { question }, { request });
		return true;
	}, ctx);
	if (!isAsked) {
		// Dropped before its card was known, maybe before the server was started anew: the card goes too.
		await withdraw(reach.host(), row.person, request, ctx);
		return nothing;
	}
	const take = await takenOf(request, ctx);
	if (take === null) return { ...nothing, took: null };
	const still = await read();
	const changes = changesIn(still?.changes ?? []).filter((change) => take.includes(keyOf(change)));
	return still === undefined || changes.length === 0 ? nothing : makeTaken(reach, still, changes, ctx);
}

/**
 * Answered, all that is there counts as said: what still differs was refused, or changed here only. What was taken but
 * could not be made is still owed.
 */
async function answered({ sources }: CodeParts, tx: Tx, factory: FactoryId, { took, problems, failed }: Answered) {
	const source = await tx.get(sources, { factory });
	const there = source === undefined ? null : codeIn(source.there);
	if (source === undefined || there === null) return;
	const [text] = problems;
	tx.update(
		sources,
		{ factory },
		{
			said: codeOut(heard(codeIn(source.said), there)),
			failed,
			asking: 0,
			took: took ?? [],
			...(text === undefined
				? {}
				: {
						failure: {
							text: [...problems, TEXTS_IN.t("codeAskedAgain")].join(" "),
							at: epochNow(),
							retry: false,
						},
					}),
		},
	);
}
