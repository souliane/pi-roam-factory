// The questions the loops ask, on a real server: one card per question, its answer told to the engine once, and a card
// the engine takes back gone from the Inbox.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, type SessionId, sessionOf, until } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import { StepHistory } from "../step-history.ts";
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

	const merge = { card: "merge", choices: ["Merge", "Not now"] } as const;
	const asksToMerge = () => {
		const ready = issue({ state: "asked-to-merge" });
		return { answer: { ...nothing, items: [ready], actions: [ask(ready, merge)] } };
	};

	/** A factory with a card that asks to merge, and the card. */
	async function toMerge() {
		const factory = await world.factory([]);
		world.says(asksToMerge(), { answer: { ...nothing, items: [issue({ state: "findings" })] } });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		return card!;
	}

	const answer = (request: string, given: { readonly choice?: string; readonly words?: string }) =>
		world.as(async (ctx) => (await ctx.get(Request, { request: request as never })).answer!({ answer: given }, ctx));

	for (const [what, given, heard] of [
		["own words alone", { words: " Round up. " }, { answer: "", words: "Round up." }],
		["a button and words", { choice: "Not now", words: "Round up." }, { answer: "Not now", words: "Round up." }],
		["a button and a nod", { choice: "Not now", words: "ok" }, { answer: "Not now" }],
		["a button and blanks", { choice: "Merge", words: "  " }, { answer: "Merge" }],
		["a button that takes no words, and a nod", { choice: "Merge", words: "ok" }, { answer: "Merge" }],
	] as const)
		it(`answered with ${what} is told so`, async () => {
			const card = await toMerge();
			await answer(card.request, given);
			assert.deepEqual(await world.picked(1), [{ key: `${SHOP}#7`, card: "merge", ...heard }]);
			await world.cards(0);
		});

	it("is not answered by a nod, blanks, a button's name or nothing, and says what to do", async () => {
		const card = await toMerge();
		for (const words of ["yes", "OK", "no.", "Merge", "  "])
			await assert.rejects(answer(card.request, { words }), /To merge, press Merge/);
		await assert.rejects(answer(card.request, {}), /To merge, press Merge/);
		await assert.rejects(answer(card.request, { choice: "Something else" }), /not one of the choices|offered/i);
		assert.equal((await world.cards(1))[0]!.request, card.request);
		assert.deepEqual(await world.picked(0), []);
	});

	it("is not merged with words that nobody would read, also from a page that still has the button", async () => {
		const card = await toMerge();
		await assert.rejects(
			answer(card.request, { choice: "Merge", words: "But round the total up first." }),
			/With words in the field, “Merge” can't be pressed: nobody would read them\. Clear the field first\./,
		);
		assert.equal((await world.cards(1))[0]!.request, card.request);
		assert.deepEqual(await world.picked(0), []);
	});

	it("about a stranger's text takes no words without a button, and says to press one", async () => {
		const factory = await world.factory([]);
		world.says(asking);
		await world.only(factory, "code");
		const [card] = await world.cards(1);

		for (const words of ["No, that is spam", "nein", "No thanks"])
			await assert.rejects(answer(card!.request, { words }), /Press Yes or No; your words go along/);

		assert.equal((await world.cards(1))[0]!.request, card!.request);
		await answer(card!.request, { choice: "Leave it", words: "No, that is spam" });
		const heard = { key: stranger.key, card: "outsider", answer: "Leave it", words: "No, that is spam" };
		assert.deepEqual(await world.picked(1), [heard]);
	});

	for (const [whose, change, comes] of [
		["a stranger's", {}, /Press a button; your words go along/],
		["somebody trusted's", { wordsDecide: true }, /^taken$/],
	] as const)
		it(`about ${whose} stuck work says whether words without a button decide`, async () => {
			const factory = await world.factory([]);
			const stuck = issue({ state: "stuck" });
			const asks = ask(stuck, { card: "stuck", choices: ["Try again", "Leave it"], ...change });
			world.says({ answer: { ...nothing, items: [stuck], actions: [asks] } });
			await world.only(factory, "code");
			const [card] = await world.cards(1);

			const alone = answer(card!.request, { words: "No thanks" });

			assert.match(await alone.then(() => "taken", String), comes);
		});

	it("that two people answer at the same moment takes one answer, with its words", async () => {
		const card = await toMerge();
		const both = await Promise.allSettled([
			answer(card.request, { words: "Round up." }),
			answer(card.request, { choice: "Merge" }),
		]);
		assert.deepEqual(both.map(({ status }) => status).toSorted(), ["fulfilled", "rejected"]);
		await world.cards(0);
		assert.equal((await world.picked(1)).length, 1);
	});

	it("whose card the engine takes back while its words come in keeps them for the next look", async () => {
		const ready = issue({ state: "asked-to-merge" });
		const gone = { ...nothing, items: [issue({ state: "found" })] };
		const factory = await world.factory([]);
		const back = { ...gone, actions: [{ type: "withdraw", key: ready.key } as const] };
		world.says(asksToMerge(), { answer: back, waitFor: "answered" }, { answer: gone });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
		await comes("its second look", () => world.asked().some(({ turn, at }) => turn === 2 && at === "start"));
		await answer(card!.request, { words: "Round up." });
		await world.cards(0);
		world.engine.allow("answered");

		const [heard] = await world.picked(1);

		assert.deepEqual(heard, { key: ready.key, card: "merge", answer: "", words: "Round up.", isLate: true });
	});

	it("that asks to merge and no longer counts stays for a person's words, which the engine hears", async () => {
		const factory = await world.factory([]);
		const ready = issue({ state: "asked-to-merge" });
		const moved = { ...nothing, items: [issue({ state: "fixing" })] };
		const takenBack = { type: "withdraw", key: ready.key, staysForWords: true } as const;
		world.says(asksToMerge(), { answer: { ...moved, actions: [takenBack] } }, { answer: moved });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		await world.ran(factory, "code");
		assert.equal((await world.cards(1))[0]!.request, card!.request);

		await answer(card!.request, { words: "Round up." });

		assert.deepEqual(await world.picked(1), [{ key: ready.key, card: "merge", answer: "", words: "Round up." }]);
		await world.cards(0);
	});

	it("keeps what a person wrote in the history of its line, for who may see the factory", async () => {
		const factory = await world.factory([]);
		const heard = { from: "asked-to-merge", to: "findings", when: "sent back with a wish", only: "" } as const;
		const step = { key: `${SHOP}#7`, ...heard, by: "person", note: "", words: "Round up." } as const;
		const sent = { ...nothing, items: [issue({ state: "findings" })], steps: [step] };
		world.says(asksToMerge(), { answer: sent });
		await world.only(factory, "code");
		const [card] = await world.cards(1);

		await answer(card!.request, { words: "Round up." });

		const work = { workspace: world.pi, thing: factory, repository: SHOP, key: step.key };
		const taken = await world.as(async (ctx) =>
			until((await ctx.get(StepHistory, work)).steps, (list) => list.length > 0, within("the history", ctx)),
		);
		assert.deepEqual([taken[0]!.when, taken[0]!.words], ["sent back with a wish", "Round up."]);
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
		const doubt = issue({ state: "stuck", branch: null });
		const choices = ["Try again", "Leave it"];
		const factory = await world.factory([]);
		world.says({ answer: { ...nothing, items: [doubt], actions: [ask(doubt, { card: "stuck", choices })] } });
		await world.only(factory, "code");
		const [card] = await world.cards(1);
		// Pi lets only the person take it back, in whose name the factory asks.
		await world.as(async (ctx) => (await ctx.get(Request, { request: card!.request })).withdraw!({}, ctx));
		await world.board(factory, "another card", ([row]) => ![null, undefined, card!.request].includes(row?.request));
		const [again] = await world.cards(1);
		assert.deepEqual(again!.input, card!.input);
		await world.ran(factory, "code");
		assert.deepEqual(await world.picked(0), []);
		await world.settle(again!.request, "Leave it");
		assert.deepEqual(await world.picked(1), [{ key: doubt.key, card: "stuck", answer: "Leave it" }]);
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
