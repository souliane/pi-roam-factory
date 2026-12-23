// One question from the card to its answer. The card is asked in the name of the person the factory works for, since only who
// asked may take it back. Its key makes it one card however often this runs.

import {
	type Ctx,
	NO_WORKSPACE,
	type PersonId,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	until,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, raiseAsServer, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { asPerson } from "../shared/as-person.ts";
import { FactoryQuestion } from "./question.ts";
import type { FactoryLine, QuestionLine } from "./tables.ts";

/** A question to ask, as the store has it. */
export type ToAsk = { readonly row: QuestionLine; readonly factory: FactoryLine };

/** The answer when a person declined. */
const DECLINED = "declined";

/** Raises the card, or finds it. */
export async function raise({ row, factory }: ToAsk, ctx: Ctx<PiRoamPrincipal>): Promise<RequestId> {
	const { question, repository, card, title, text, choices, links, session, seen } = row;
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
				factory: factory.factory,
				...(session === NO_WORKSPACE ? {} : { session }),
				...(seen === undefined ? {} : { seen }),
			},
			why: title,
			by: { kind: "person", person: factory.person },
			key: question,
		},
		ctx,
	);
	return request;
}

/** How a card ended: with an answer, declined, or without anybody saying anything. */
type Settled =
	{ readonly kind: "answered"; readonly result: unknown } | { readonly kind: "declined" } | { readonly kind: "none" };

/** Waits for the card's end. */
export async function outcomeOf(request: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<Settled> {
	const { outcome } = await ctx.get(RequestOutcomeOf, { request });
	const settled = await until(outcome, ({ kind }) => kind !== "open", ctx);
	if (settled.kind === "declined") return { kind: "declined" };
	// Taken back by the person it was asked as: a no. Closed any other way: nobody said anything.
	if (settled.kind === "closed" && settled.why === "withdrawn") return { kind: "declined" };
	return settled.kind === "resolved" ? { kind: "answered", result: settled.result } : { kind: "none" };
}

/** Waits for the card's end; answers the picked choice or `DECLINED`; `null`: nobody answered, so it is asked again. */
export async function answerOf(request: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<string | null> {
	const settled = await outcomeOf(request, ctx);
	if (settled.kind === "none") return null;
	if (settled.kind === "declined") return DECLINED;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the request's own type checked the answer before it settled
	return (settled.result as { choice: string }).choice;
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
