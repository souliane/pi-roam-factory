// The job that follows one card from its raising to its answer. The answer is a run: its row and its job are written in the
// commit that ends this one, so it happens once, however often somebody presses or the server restarts.

import {
	type Ctx,
	NO_WORKSPACE,
	type PiRoamPrincipal,
	type RequestId,
	reportError,
	type Static,
	sleep,
	until,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { listedOf } from "../shared/session-end.ts";
import { LOOP_GONE, saidOf } from "./answer.ts";
import { LoopNews } from "./contract.ts";
import { Card, type CardArgs } from "./jobs.ts";
import { keyOf, type Parts } from "./store-parts.ts";
import { NEW_RUN } from "./store-routine.ts";

/** The pause after a failure; it grows up to the longest. */
const AGAIN_MS = 5000;
const LONGEST_MS = 60_000;

const NOTHING = { suggestion: "", words: "", by: "", isThere: false };

export function cardJob(parts: Parts) {
	const { self, rows, tx } = parts;
	return self.job(Card, {
		run: async (args, ctx) => {
			for (let failed = 1; ; failed += 1) {
				try {
					return await answered(parts, args, ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					// Its place went with its list: there is nobody to tell any more.
					if ((await tx((own) => own.get(rows.lists, { list: args.list }), ctx)) === undefined) return NOTHING;
					reportError("souliane.loops: a card could not be followed; tried again", error, ctx);
					await sleep(Math.min(failed * AGAIN_MS, LONGEST_MS), ctx);
				}
			}
		},
		finish: async (outcome, own) => {
			if (outcome.kind !== "done") return;
			const { isThere, ...said } = outcome.result;
			if (said.suggestion === "" && said.words === "") return;
			const { list, loop, person, workspace, session, machine, name, told: about } = outcome.args;
			const wish = { ...said, name, about };
			const run = uuidv7();
			if ((await own.get(rows.loops, keyOf(outcome.args))) === undefined) {
				const told = { ...about, title: LOOP_GONE, said: saidOf(wish) };
				own.start(parts.jobs().card, { ...outcome.args, run, told, offer: null }, { key: run });
				return;
			}
			const at = isThere ? { session, machine } : {};
			own.put(rows.runs, { ...NEW_RUN, run, list, loop, person, workspace, ...at, wish });
			own.start(parts.jobs().run, { run }, { key: run });
		},
	});
}

/** Raises the card, or finds it, and waits for what a person says on it. */
async function answered(parts: Parts, args: CardArgs, ctx: Ctx<PiRoamPrincipal>): Promise<typeof NOTHING> {
	const request = await raised(parts, args, ctx);
	const { outcome } = await ctx.get(RequestOutcomeOf, { request });
	const settled = await until(outcome, ({ kind }) => kind !== "open", ctx);
	// Run out, declined or put away: nobody wants anything of it.
	if (settled.kind !== "resolved") return NOTHING;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: `answerAt` checks it and brings it to this version.
	const { suggestion = "", words = "" } = LoopNews.answerAt(settled.result) as Static<typeof LoopNews.answer>;
	const { session } = args;
	const isThere = session !== NO_WORKSPACE && (await listedOf(parts.host(), [session], ctx)).has(session);
	return { suggestion, words: words.trim(), by: settled.answers[0]?.name ?? "", isThere };
}

/** Puts the card into the person's Inbox, or finds it. */
async function raised(
	{ rows, tx }: Parts,
	{ run, person, workspace, session, name, told: { title, said, document }, offer }: CardArgs,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<RequestId> {
	// Without an offer its loop is gone, which asks nothing. Else the run's row has it: a job's args can't get more.
	const asks = offer === null ? false : (await tx((own) => own.get(rows.runs, { run }), ctx))?.asks;
	const input = {
		name,
		text: title.slice(0, 1000),
		document: document === "" ? null : document,
		session: session === NO_WORKSPACE ? null : session,
		...(said === "" ? {} : { said }),
		...(offer === null ? {} : { suggestions: [...offer.suggestions] }),
		...(offer === null || offer.link === "" ? {} : { link: offer.link }),
		...(asks === undefined ? {} : { asks }),
	};
	const by = { kind: "person", person } as const;
	const asked = { workspace, input, why: name, by, to: [person], key: run };
	return (await raiseAsServer(await ctx.get(Things, {}), LoopNews, asked, ctx)).request;
}
