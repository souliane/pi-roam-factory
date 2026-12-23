// Following one question's card on the server until its answer reached the agent that asked: the request's outcome is a
// value (`RequestOutcomeOf`), so a settlement made while the server was down is found at the next start, and the input
// carries the request's id, so however often this runs it is placed once.

import { type Ctx, isChordError, type PiRoamPrincipal, reportError, sleep, until } from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf } from "@earendil-works/pi-roam/v1/server";
import { ConversationChoice, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { type Told, toldOf } from "./answer.ts";
import { InboxAnswer } from "./contract.ts";
import type { Question } from "./own.server.ts";

/** The wait after a first failure; it doubles up to `LONGEST`. */
const FIRST_DELAY = 1000;
const LONGEST = 60_000;

/** Reads the question now; `undefined` once its session was removed. */
export type ReadQuestion = (ctx: Ctx<PiRoamPrincipal>) => Promise<Question | undefined>;

/**
 * Waits for the outcome of the question `read` gives and tells the agent that asked; answers whether an agent
 * closed its card, whose words are kept then. A failure (the session archived meanwhile, its worker closing) is tried again
 * until it holds or the question is gone; only `ctx`'s abort ends it otherwise.
 */
export async function followed(read: ReadQuestion, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	for (let delay = FIRST_DELAY; ; delay = Math.min(delay * 2, LONGEST)) {
		try {
			return await settledAndTold(read, ctx);
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			reportError("souliane.inbox: an answer on its way to its agent; tried again", error, ctx);
			await sleep(delay, ctx);
		}
	}
}

async function settledAndTold(read: ReadQuestion, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const asked = await read(ctx);
	if (asked === undefined) return false;
	const { outcome } = await ctx.get(RequestOutcomeOf, { request: asked.asked.request });
	const settled = await until(outcome, (now) => now.kind !== "open", ctx);
	if (settled.kind === "gone" || settled.kind === "open") return false;
	// Read again: what an agent closes a card with is recorded before the card closes.
	const question = await read(ctx);
	if (question === undefined) return false;
	const told = toldOf(question, settled);
	if (told !== undefined) await tell(question, told, ctx);
	return settled.kind === "closed" && (question.chat !== null || question.back !== null);
}

/** Puts `told` in front of the agent that asked; of the main one once the asking conversation was put away. */
async function tell({ session, asked }: Question, { author, text, data }: Told, ctx: Ctx<PiRoamPrincipal>) {
	const { archived } = await ctx.get(ConversationChoice, { session, conversation: asked.conversation });
	const away = await until(archived, () => true, ctx);
	const control = await ctx.get(SessionControl, { session });
	const input = {
		author,
		text,
		entry: { kind: InboxAnswer.kind, data },
		requestId: asked.request,
		whenBusy: "steer",
	} as const;
	try {
		await control.send(away ? input : { ...input, conversation: asked.conversation }, ctx);
	} catch (error) {
		// The conversation is no more: the session's main agent hears of it instead.
		if (away || !isChordError(error, "invalid")) throw error;
		await control.send(input, ctx);
	}
}
