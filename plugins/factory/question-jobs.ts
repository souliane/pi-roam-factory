// The questions' two jobs: one follows a question from its card to its answer, one takes a card back.

import {
	type Context,
	type Ctx,
	epochNow,
	type PiRoamPrincipal,
	type RequestId,
	reportError,
	sleep,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { Question, Withdraw } from "./jobs.ts";
import { lookAgain } from "./more.ts";
import { answered } from "./question-answer.ts";
import { askerOf, isMore, putAt, SIGN_IN, shownFrom } from "./question-keys.ts";
import { answerOf, raise, type Said, type ToAsk, withdraw } from "./question-run.ts";
import { refused } from "./refused.ts";
import { putQuestion } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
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
					const answer = await askedOnce(parts, question, ctx);
					await lookAgain(parts, question, answer, ctx);
					return { answer };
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
				// Nobody answered: that is no answer, so it is asked again, on a new card. What a chat asked for, a chat
				// asks for again.
				tx.delete(rows.questions, { question });
				if (isMore(row)) return;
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
	const now = await whenItIsTime(parts, id, ctx);
	if (now === undefined) return "";
	const request = await shown(parts, now, ctx);
	return request === undefined ? "" : choiceOf(parts, id, await answerOf(request, now.row.choices, ctx), ctx);
}

/** Its card, also where it is up already; `undefined`: it isn't asked any more, and its card is gone. */
async function shown(
	{ rows, reach, tx }: Parts,
	now: ToAsk,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<RequestId | undefined> {
	const request = await raise(now, ctx);
	const { factory, name, key, question } = now.row;
	const still = await tx(async (own) => {
		const row = await own.get(rows.questions, { question });
		if (row === undefined || isAnswered(row)) return false;
		own.update(rows.questions, { question }, { request });
		own.update(rows.items, { factory, name, key }, { request });
		return true;
	}, ctx);
	if (still) return request;
	// Taken back before its card was known, or answered on the Board or in a chat: the card goes too.
	await withdraw(reach.host(), askerOf(now.row) ?? now.factory.person, request, ctx);
	return undefined;
}

/** Somebody at the Board doesn't wait for the card about work `key`: it comes now, the one that would have come later. */
export async function askNow(parts: Parts, { key, ...at }: At & { readonly key: string }, ctx: Context) {
	const now = await parts.tx(async (own) => {
		const open = (await parts.rows.questionsAt(own, at)).find((each) => each.key === key && !isAnswered(each));
		return open && toAsk(parts, own, open.question);
	}, ctx);
	const bringUp = (own: Ctx<PiRoamPrincipal>) => (now === undefined ? undefined : shown(parts, now, own));
	const request = await parts.reach.host().root(async (own: Ctx<PiRoamPrincipal>) => bringUp(own), ctx);
	if (request === undefined) throw refused("notAsked");
	return { request };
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

/** Question `id` once its card may be shown; `undefined`: it isn't asked any more, and nobody saw it. */
async function whenItIsTime(parts: Parts, id: string, ctx: Ctx<PiRoamPrincipal>): Promise<ToAsk | undefined> {
	while (true) {
		const now = await parts.tx((own) => toAsk(parts, own, id), ctx);
		if (now === undefined || now.from <= epochNow()) return now;
		// Not longer: somebody may have it shown now, and answer.
		await sleep(Math.min(now.from - epochNow(), AGAIN_MS), ctx);
	}
}

/** Question `id` with its factory, and from when on it is asked; `undefined`: one of them is gone, or it is answered. */
async function toAsk(
	{ rows, reach }: Parts,
	tx: Tx,
	question: string,
): Promise<(ToAsk & { readonly from: number }) | undefined> {
	const row = await tx.get(rows.questions, { question });
	const factory = row === undefined ? undefined : await tx.get(rows.factories, { factory: row.factory });
	if (row === undefined || factory === undefined || isAnswered(row)) return undefined;
	const since = putAt(question);
	// Ids never go back in time, the machine's clock may: then nobody knows how long it has waited.
	const isLost = since > epochNow() + AGAIN_MS;
	// It is on its card already, or somebody in a chat waits for it.
	if (isMore(row)) return { row, factory, from: shownFrom(row) };
	if (row.request !== NO_REQUEST) return { row, factory, from: 0 };
	// Later, not never: a question that isn't asked any more ends its job, as if somebody had answered.
	if (!(await rows.hasLoopOn(tx, row.factory))) return { row, factory, from: epochNow() + LONGEST_MS };
	// Nothing goes on without it.
	if (row.key === SIGN_IN || isLost) return { row, factory, from: 0 };
	const items = await rows.itemsAt(tx, row);
	const from = reach.engine().askedFrom({
		card: row.card === "check" ? "stuck" : row.card,
		item: items.find(({ key }) => key === row.key)?.item,
		items: items.map(({ item }) => item),
		steps: await rows.stepsOf(tx, row),
		since,
	});
	return { row, factory, from };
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
