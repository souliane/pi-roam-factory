// The questions' two jobs: one follows a question from its card to its answer, one takes a card back.

import { type Ctx, type PiRoamPrincipal, reportError, sleep, type Tx, uuidv7 } from "@earendil-works/pi-roam/v1";
import { Question, Withdraw } from "./jobs.ts";
import { answered } from "./question-answer.ts";
import { answerOf, raise, type Said, type ToAsk, withdraw } from "./question-run.ts";
import { putQuestion } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import { isAnswered } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

/** The pause after a card that could not be raised; it grows by itself up to the longest. */
const AGAIN_MS = 5000;
const LONGEST_MS = 60_000;

/** The job that asks one question. */
export function questionJob(parts: Parts) {
	const { self, rows } = parts;
	return self.job(Question, {
		run: async ({ question }, ctx) => {
			for (let failed = 1; ; failed += 1) {
				try {
					return { answer: await askedOnce(parts, question, ctx) };
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("souliane.factory: a question could not be asked; tried again", error, ctx);
					await sleep(Math.min(failed * AGAIN_MS, LONGEST_MS), ctx);
				}
			}
		},
		finish: async (outcome, tx) => {
			const { question } = outcome.args;
			const row = await tx.get(rows.questions, { question });
			// Taken back, answered in a chat, or its repository is gone.
			if (row === undefined || isAnswered(row)) return;
			if (outcome.kind === "failed") return putQuestion(parts, tx, row);
			const { answer } = outcome.result;
			if (answer === null) {
				// Nobody answered: that is no answer, so it is asked again, on a new card.
				tx.delete(rows.questions, { question });
				return putQuestion(parts, tx, { ...row, question: uuidv7(), request: NO_REQUEST });
			}
			await answered(parts, tx, row, { answer, words: row.words });
		},
	});
}

/**
 * Raises question `id`'s card and waits for its answer; `""`: it is no longer asked, or words alone were written; `null`:
 * nobody answered.
 */
async function askedOnce(parts: Parts, id: string, ctx: Ctx<PiRoamPrincipal>): Promise<string | null> {
	const { rows, reach, tx } = parts;
	const now = await tx((own) => toAsk(parts, own, id), ctx);
	if (now === undefined) return "";
	const request = await raise(now, ctx);
	const { factory, name, key } = now.row;
	const still = await tx(async (own) => {
		if ((await own.get(rows.questions, { question: id })) === undefined) return false;
		own.update(rows.questions, { question: id }, { request });
		own.update(rows.items, { factory, name, key }, { request });
		return true;
	}, ctx);
	if (still) return choiceOf(parts, id, await answerOf(request, now.row.choices, ctx), ctx);
	// Taken back before its card was known: the card goes too.
	await withdraw(reach.host(), now.factory.person, request, ctx);
	return "";
}

/**
 * The choice that `said` picked. A job's result can't grow (Pi Roam would hold back one under way), so the job writes the
 * words into the question's row itself, where they count once it has ended.
 */
async function choiceOf(
	{ rows, tx }: Parts,
	question: string,
	said: Said | null,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string | null> {
	if (said === null) return null;
	await tx(async (own) => {
		if (said.words !== "" && (await own.get(rows.questions, { question })) !== undefined)
			own.update(rows.questions, { question }, { words: said.words });
	}, ctx);
	return said.answer;
}

/** Question `id` with its factory; `undefined`: one of them is gone. */
async function toAsk({ rows }: Parts, tx: Tx, question: string): Promise<ToAsk | undefined> {
	const row = await tx.get(rows.questions, { question });
	const factory = row === undefined ? undefined : await tx.get(rows.factories, { factory: row.factory });
	return row === undefined || factory === undefined ? undefined : { row, factory };
}

/** The job that takes one card back. */
export function withdrawJob({ self, reach }: Parts) {
	return self.job(Withdraw, {
		run: async ({ request, person }, ctx) => {
			await withdraw(reach.host(), person, request, ctx);
			return {};
		},
	});
}
