// The way of an answer to the agent that asked, when that agent is put away, gone, or can't be reached just now: the
// person has answered, so the answer has to arrive, and once.
import assert from "node:assert/strict";
import { it } from "node:test";
import {
	type Ctx,
	constant,
	BACKGROUND_CONTEXT as context,
	epochOf,
	invalid,
	type PiRoamPrincipal,
	type RequestId,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf } from "@earendil-works/pi-roam/v1/server";
import { ConversationChoice, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { followed } from "../follow.ts";
import type { Question } from "../own.server.ts";

const request = "r1" as RequestId;
const question: Question = {
	session: ids.session("shop"),
	asked: { request, conversation: ids.conversation("7"), after: 1, question: "Which database?" },
	chat: null,
	back: null,
};

/** Follows the question, which expired; answers whom each send was for. `send`: what the n-th one runs into. */
async function sentTo(archived: boolean, send: (nth: number) => void = () => {}) {
	const tried: (string | undefined)[] = [];
	const kept = new Map<unknown, unknown>([
		[RequestOutcomeOf, { outcome: constant({ kind: "expired", request, at: epochOf(0) }) }],
		[ConversationChoice, { archived: constant(archived) }],
		[
			SessionControl,
			{
				send: async (input: { readonly conversation?: string; readonly requestId: string }) => {
					assert.equal(input.requestId, request, "by this it is placed once, however often it is sent");
					tried.push(input.conversation);
					send(tried.length);
				},
			},
		],
	]);
	// The stand-ins have only what following asks of them.
	const ctx = Object.create(context, { get: { value: async (token: unknown) => kept.get(token) } });
	await followed(async () => question, ctx as Ctx<PiRoamPrincipal>);
	return tried;
}

it("goes to the agent that asked", async () => {
	assert.deepEqual(await sentTo(false), ["7"]);
});

it("goes to the main agent once the one that asked was put away", async () => {
	assert.deepEqual(await sentTo(true), [undefined]);
});

it("goes to the main agent when the one that asked is gone", async () => {
	const gone = (nth: number) => {
		if (nth === 1) throw invalid("args", "no such conversation");
	};
	assert.deepEqual(await sentTo(false, gone), ["7", undefined]);
});

it("is sent again after a failure, to the same agent", async () => {
	const away = (nth: number) => {
		if (nth === 1) throw new Error("the worker closes");
	};
	assert.deepEqual(await sentTo(false, away), ["7", "7"]);
});
