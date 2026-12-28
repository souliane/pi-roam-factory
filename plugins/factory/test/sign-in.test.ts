// Nobody is signed in to GitHub: one card for the whole factory, which goes by itself once it works again.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { Request, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import { NOBODY_SIGNED_IN, Trouble } from "../engine/trouble.ts";
import { signInText } from "../sign-in-card.ts";
import { nothing, SHOP, World } from "./kit.ts";

const BOOKS = "acme/bakery";
const OUT = { trouble: { text: NOBODY_SIGNED_IN, retry: false } };

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const waiting = (factory: FactoryId, count: number) =>
	world.with(factory, (held, ctx) => until(held.figures!, (now) => now.waiting === count, ctx));
const textOf = (card: Awaited<ReturnType<World["cards"]>>[number]) => (card.input as { text: string }).text;

/** Two repositories, a loop that is on and failed in both, and the card. */
async function signedOut() {
	const factory = await world.factory([], [SHOP, BOOKS]);
	await waiting(factory, 0);
	signedInAgain(false);
	await world.only(factory, "code");
	await failedIn(factory, SHOP);
	await failedIn(factory, BOOKS);
	const [card] = await world.cards(1);
	return { factory, card: card! };
}

/** What GitHub says from now on, to the loops and to the checks. */
function signedInAgain(isSignedIn: boolean): void {
	world.says(isSignedIn ? { answer: nothing } : OUT);
	world.engine.warnings = isSignedIn ? [] : new Trouble(NOBODY_SIGNED_IN);
}

async function failedIn(factory: FactoryId, repository: string) {
	await world.with(factory, (held, ctx) => held.runNow!({ loop: "code", repository }, ctx));
	await world.run(factory, "code", `the failure in ${repository}`, ({ failure }) => failure !== null, repository);
	await world.with(factory, (held, ctx) => held.runNow!({ loop: "code", repository }, ctx));
}

/** The loop looks once more, with nobody signed in. */
const looksAgain = (factory: FactoryId) => world.ran(factory, "code");

const answer = (request: string, given: { readonly choice?: string; readonly words?: string }) =>
	world.as(async (ctx) => (await ctx.get(Request, { request: request as never })).answer!({ answer: given }, ctx));

it("asks once for the whole factory, counts as waiting, and goes when GitHub answers again", async () => {
	const { factory, card } = await signedOut();
	const [first, second, last] = textOf(card).split("\n\n");
	assert.equal(first, "You needn't do anything with this card: it goes by itself once it works again.");
	assert.match(second!, /^The factory in “[^”]+” stands still, .+ on the machine “[^”]+”\./);
	assert.match(last!, /`gh auth login`$/);
	await waiting(factory, 1);

	signedInAgain(true);
	await world.ran(factory, "code");
	await world.cards(0);
	await waiting(factory, 0);
});

for (const [how, given] of [
	["in words, from a page that still had a field", { words: "Do it yourself, or tell me what to do." }],
	["with its button", { choice: "I know" }],
	["with a no", undefined],
] as const)
	it(`answered ${how} brings no second card until GitHub worked in between`, async () => {
		const { factory, card } = await signedOut();
		await (given === undefined ? world.settle(card.request, undefined) : answer(card.request, given));
		await waiting(factory, 0);
		await looksAgain(factory);
		await looksAgain(factory);
		await world.cards(0);

		signedInAgain(true);
		await looksAgain(factory);
		signedInAgain(false);
		await looksAgain(factory);
		await world.cards(1);
	});

it("is asked by no factory that is off, neither by a check nor by a look by hand, and its page says it", async () => {
	const factory = await world.factory([]);
	signedInAgain(false);
	await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	await failedIn(factory, SHOP);
	await world.with(factory, (held, ctx) =>
		until(held.repositories!, ([row]) => row?.failure?.text === NOBODY_SIGNED_IN, within("what the check says", ctx)),
	);
	await waiting(factory, 0);
	await world.cards(0);
});

for (const [what, isAnswered] of [
	["goes", false],
	["is forgotten where somebody answered", true],
] as const)
	it(`${what} with the last loop that is switched off, and comes once when one is on again`, async () => {
		const { factory, card } = await signedOut();
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "ship", on: true }, ctx));
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: false }, ctx));
		assert.equal((await world.cards(1))[0]!.request, card.request);
		if (isAnswered) await answer(card.request, { choice: "I know" });

		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "off" }, ctx));

		await world.cards(0);
		await waiting(factory, 0);
		await world.only(factory, "code");
		assert.notEqual((await world.cards(1))[0]!.request, card.request);
		await waiting(factory, 1);
	});

it("comes from the check of a repository, too, and never from another failure", async () => {
	const factory = await world.factory([]);
	world.says({ trouble: { text: "GitHub said: 500", retry: true } });
	await world.only(factory, "code");
	await failedIn(factory, SHOP);
	await world.cards(0);
	world.engine.warnings = new Trouble(NOBODY_SIGNED_IN);
	await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	await world.cards(1);
	world.engine.warnings = [];
	await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	await world.cards(0);
});

it("says what it can where neither its place nor its machine has a name", () => {
	const text = signInText({ place: "", machine: "" });
	assert.match(text, /\n\nA factory stands still, since nobody is signed in to GitHub on its machine\./);
});
