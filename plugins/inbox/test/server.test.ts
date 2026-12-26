// The questions on the server, held as their callers hold them: a session's questions are its own worker's alone, a
// settlement names an open question of that session, and a session removed for good takes its questions along.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type RequestId,
	type SessionId,
	SessionRequestWrites,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, refused, TEST_MODEL_PROVIDER, testServer, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { QuestionStore } from "../own.server.ts";
import { ChatAnswer, SessionQuestions } from "../own.ts";
import { type At, answersIn, cards, saidTimes, say, sessionTaking, settleCard, transcript } from "./session-kit.ts";
import "../../shared/test/on-disk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ASK = { script: 'return await tools.souliane__inbox__questions__ask({ question: "DB?" });' };

let at: At;
beforeEach(async () => {
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	at = { server, owner: await owner(server, context) };
});
afterEach(async () => {
	await at?.server.close(context);
});

it("gives a session's questions to its own worker alone, and lets it settle only its own", async () => {
	const mine = await sessionTaking(at, [ASK, "Asked."]);
	const other = await sessionTaking(at, ["Hi."]);
	await asked(mine);
	const [card] = await cards(at, 1);
	const request = card!.request;

	for (const caller of [worker(other), at.owner, { kind: "server" } as const])
		await refused(
			asCaller(caller, (ctx) => ctx.get(SessionQuestions, { session: mine })),
			"forbidden",
		);
	assert.match(await settled(other, request), /it is not an open question of this session/);
	assert.equal(await settled(mine, "r2" as RequestId), await settled(other, request), "no word on which exist");
	await refused(
		asCaller(worker(mine), (ctx) => ctx.get(ChatAnswer, { request })),
		"forbidden",
	);
	assert.equal(await settled(mine, request), "settled");
});

it("lets a person's answer win over a question taken back in the same moment", async () => {
	const session = await sessionTaking(at, [ASK, "Asked.", "Thanks."]);
	await asked(session);
	const [card] = await cards(at, 1);
	const request = card!.request;
	const conversation = ids.conversation("1");
	// Between the tool's two steps: the reason is kept, the card still open.
	await asCaller(worker(session), async (ctx) =>
		(await ctx.get(SessionQuestions, { session })).takingBack({ request, why: "Found it.", conversation }, ctx),
	);
	await settleCard(at, request, "SQLite");
	const receipt = await asCaller(worker(session), async (ctx) =>
		(await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx),
	);
	assert.equal(receipt.status, "resolved");
	const entries = await transcript(at, session, "the run the answer starts", saidTimes("Thanks."));
	assert.deepEqual(
		answersIn(entries).map(({ status, text }) => [status, text]),
		[["answered", "SQLite"]],
	);
});

it("forgets a removed session's questions, and no other's", async () => {
	const gone = await sessionTaking(at, [ASK, "Asked."]);
	const kept = await sessionTaking(at, [ASK, "Asked."]);
	for (const session of [gone, kept]) await asked(session);
	assert.equal(await settled(gone, await firstOpen(gone)), "settled");

	const things = await thingsStore(at.server.host, context);
	const open = await firstOpen(gone);
	await things.removeWorkspace({ workspace: gone }, context);
	// The removal's sweep runs in the background: the case's timeout bounds the wait.
	while ((await rowsOf(open)) > 0) await pause(50);
	assert.equal(await rowsOf(await firstOpen(kept)), 1);
});

/** Has `session`'s agent ask its question, kept on the server once its run ended. */
async function asked(session: SessionId): Promise<void> {
	await say(at, session, "Go.");
	await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
}

/** Settles `request` as `session`'s worker; its refusal's words, the request's id left out. */
function settled(session: SessionId, request: RequestId): Promise<string> {
	const settling = { request, text: "SQLite", conversation: ids.conversation("1") };
	return asCaller(worker(session), async (ctx) => {
		await (await ctx.get(SessionQuestions, { session })).settling(settling, ctx);
		return "settled";
	}).catch((error: Error) => error.message.replace(request, "it"));
}

const worker = (session: SessionId) => ({ kind: "worker", session }) as const;

/** The request of `session`'s oldest open question. */
function firstOpen(session: SessionId): Promise<RequestId> {
	return asServer(async (ctx) => (await (await ctx.get(QuestionStore, {})).open({ session }, ctx))[0]!.request);
}

/** How many rows the store keeps of `request`: one or none. */
function rowsOf(request: RequestId): Promise<number> {
	return asServer(
		async (ctx) => (await (await ctx.get(QuestionStore, {})).questions.of.page({ request }, 1, ctx)).items.length,
	);
}

function asServer<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return at.server.host.root(fn, context);
}

async function asCaller<T>(who: PiRoamPrincipal, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await at.server.client(who, context)).root(fn, context);
}
