// The questions the loops ask, on a real server: one card per question, its answer told to the engine once, and a card
// the engine takes back gone from the Inbox.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ask, issue, nothing, resultsOf, SHOP, type Step, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const stranger = issue({ state: "asked", tries: 0, note: "Waits for your yes before an agent reads it." });
const asking = { answer: { ...nothing, items: [stranger], actions: [ask(stranger)] } };

describe("a question", () => {
	it("is one card however often the engine asks, on its line of the Board, also after a restart", async () => {
		const factory = await world.factory([]);
		world.says(asking, asking, { answer: { ...nothing, items: [{ ...stranger, state: "building" }] } });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		assert.deepEqual(card!.input, {
			card: "outsider",
			repository: SHOP,
			text: "Start work on #7 by zoe?",
			choices: ["Start work", "Leave it"],
			links: [{ label: "#7", url: stranger.url }],
			factory,
		});
		assert.equal(card!.why, "#7 Add a gift card");
		await world.board(factory, "the card on its line", ([row]) => row?.request === card!.request);
		await world.ran(factory, "code");
		await world.restart();
		assert.equal((await world.cards(1))[0]!.request, card!.request);
		await assert.rejects(world.settle(card!.request, "Something else"));
		await world.settle(card!.request, "Start work");
		assert.deepEqual(await world.picked(1), [{ key: stranger.key, card: "outsider", answer: "Start work" }]);
		const [line] = await world.board(factory, "the work begun", ([row]) => row?.state === "building");
		assert.equal(line!.request, null);
		// Told once: the next run hears of no answer.
		await world.ran(factory, "code");
		assert.equal((await world.picked(1)).length, 1);
	});

	it("that is declined is told as declined", async () => {
		const factory = await world.factory([]);
		world.says(asking, { answer: { ...nothing, items: [{ ...stranger, state: "declined" }] } });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		await world.settle(card!.request, undefined);
		assert.deepEqual(await world.picked(1), [{ key: stranger.key, card: "outsider", answer: "declined" }]);
	});

	it("that somebody took back has no answer: it is asked again, and nothing is declined", async () => {
		const doubt = issue({ state: "asked-to-build", branch: null });
		const choices = ["Do it as proposed", "Do it as written", "Leave it"];
		const factory = await world.factory([]);
		world.says({ answer: { ...nothing, items: [doubt], actions: [ask(doubt, { card: "check", choices })] } });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		// Pi lets only the person take it back, in whose name the factory asks.
		await world.as(async (ctx) => (await ctx.get(Request, { request: card!.request })).withdraw!({}, ctx));
		await world.board(factory, "another card", ([row]) => ![null, undefined, card!.request].includes(row?.request));
		const [again] = await world.cards(1);
		assert.deepEqual(again!.input, card!.input);
		await world.ran(factory, "code");
		assert.deepEqual(await world.picked(0), []);
		await world.settle(again!.request, "Do it as written");
		assert.deepEqual(await world.picked(1), [{ key: doubt.key, card: "check", answer: "Do it as written" }]);
	});

	it("is no agent's to take back", async () => {
		const factory = await world.factory([]);
		world.says(asking);
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		const take = `return await tools.souliane__inbox__questions__withdraw({ request: "${card!.request}", why: "Needless." })`;
		const session = await chatTaking([{ tool: "codemode", input: { code: `${take}.catch(String);` } }, "Refused."]);
		await world.say(session, "Tidy my Inbox.");
		const entries = await world.transcript(session, "the refusal", (now) => resultsOf(now).length > 0);
		assert.match(resultsOf(entries)[0]!, /not an open question of this session/);
		assert.equal((await world.cards(1))[0]!.request, card!.request);
	});

	it("goes when the engine takes it back, and its answer with it", async () => {
		const factory = await world.factory([]);
		const back = {
			answer: { ...nothing, items: [stranger], actions: [{ type: "withdraw", key: stranger.key } as const] },
		};
		world.says(asking, back);
		await world.only(factory, "code");
		await world.cards(1);
		await world.ran(factory, "code");
		await world.cards(0);
		await world.ran(factory, "code");
		assert.deepEqual(await world.picked(0), []);
	});

	it("goes with its repository", async () => {
		const factory = await world.factory([]);
		world.says(asking);
		await world.only(factory, "code");
		await world.cards(1);
		await world.with(factory, (held, ctx) => held.removeRepository!({ repository: SHOP }, ctx));
		await world.cards(0);
		assert.deepEqual(await world.board(factory, "an empty board", (rows) => rows.length === 0), []);
	});
});

/** A chat in Pi whose agent takes `steps`. */
async function chatTaking(steps: readonly Step[]): Promise<SessionId> {
	const model = await world.model(steps);
	return world.server.host.root(async (ctx) => {
		const by = { kind: "person", person: world.owner.person } as const;
		const spec = { workspace: world.pi, name: "Chat", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, spec, ctx)).workspace);
	}, context);
}
