// One question from the card to its answer. The card is asked in the name of the person the factory works for, since only who
// asked may take it back; what a chat asked for, in the name of its person, who alone gets it. Its key makes it one card however often this runs.

import {
	type Ctx,
	callerKeyOf,
	NO_WORKSPACE,
	type PersonId,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	type ThingId,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, raiseAsServer, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { asPerson } from "../shared/as-person.ts";
import { saysSomething } from "./engine/own-words.ts";
import { FactoryQuestion } from "./question.ts";
import { askerOf, SIGN_IN } from "./question-keys.ts";
import { type Names, signInText } from "./sign-in-card.ts";
import type { FactoryLine, QuestionLine } from "./tables.ts";

/** A question to ask, as the store has it. */
export type ToAsk = { readonly row: QuestionLine; readonly factory: FactoryLine };

/** The answer when a person declined. */
const DECLINED = "declined";

/** What a person said on a card: a choice (`""`: none), their own words (`""`: none), or both. */
export type Said = { readonly answer: string; readonly words: string };

/** Raises the card, or finds it. */
export async function raise({ row, factory }: ToAsk, ctx: Ctx<PiRoamPrincipal>): Promise<RequestId> {
	const { question, repository, card, title, choices, links, wordsDecide, session, seen } = row;
	const text = row.key === SIGN_IN ? signInText(await namesOf(factory, ctx)) : row.text;
	const asker = askerOf(row);
	const { request } = await raiseAsServer(
		await ctx.get(Things, {}),
		FactoryQuestion,
		{
			workspace: factory.workspace,
			input: {
				card,
				repository,
				text,
				choices,
				links,
				...(wordsDecide ? { wordsDecide } : {}),
				factory: factory.factory,
				...(session === NO_WORKSPACE ? {} : { session }),
				...(seen === undefined ? {} : { seen }),
			},
			why: title,
			by: { kind: "person", person: asker ?? factory.person },
			...(asker === undefined ? {} : { to: [asker] }),
			key: question,
		},
		ctx,
	);
	return request;
}

/** What a factory's place and its machine are called; the card comes without a name, too. */
export async function namesOf({ workspace, location }: FactoryLine, ctx: Ctx<PiRoamPrincipal>): Promise<Names> {
	const things = await ctx.get(Things, {});
	const callerKey = callerKeyOf({ kind: "server" });
	const nameOf = async (thing: ThingId | WorkspaceId) => {
		// biome-ignore lint/plugin: the card comes all the same, and says it without the name.
		const there = await things.answerOf({ workspace, thing, callerKey }, ctx).catch(() => null);
		return there?.name ?? "";
	};
	return { place: await nameOf(workspace), machine: location === null ? "" : await nameOf(location.machine) };
}

/**
 * Waits for the card's end; answers what the person said, a choice being `DECLINED` when they declined; `null`: nobody
 * answered, so it is asked again. Words that say no more than a nod or a button are left out.
 */
export async function answerOf(
	request: RequestId,
	choices: readonly string[],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Said | null> {
	const { outcome } = await ctx.get(RequestOutcomeOf, { request });
	const settled = await until(outcome, ({ kind }) => kind !== "open", ctx);
	if (settled.kind === "declined") return { answer: DECLINED, words: "" };
	// Run out, closed or taken back, by whomever: nobody said anything, least of all no.
	if (settled.kind !== "resolved") return null;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the request's own type checked the answer before it settled
	const { choice = "", words = "" } = settled.result as { choice?: string; words?: string };
	return { answer: choice, words: saysSomething(words, choices) ? words.trim() : "" };
}

/** Who answered card `request` with what settled it. */
export async function answererOf(request: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<PersonId | undefined> {
	const settled = await until((await ctx.get(RequestOutcomeOf, { request })).outcome, () => true, ctx);
	return settled.kind === "resolved" ? settled.answers.at(-1)?.person : undefined;
}

/** Takes card `request` back, as `person`, who asked it; one that ended already stays as it is. */
export async function withdraw(
	host: ServerRuntime["host"],
	person: PersonId,
	request: RequestId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const { outcome } = await ctx.get(RequestOutcomeOf, { request });
	const now = await until(outcome, () => true, ctx);
	if (now.kind !== "open") return;
	await asPerson(
		host,
		person,
		async (own) => {
			await (await own.get(Request, { request })).withdraw?.({}, own);
		},
		ctx,
	);
}
