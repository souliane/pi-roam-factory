// Nobody is signed in to GitHub: one card for the whole factory, which goes by itself once it works again.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { Request, until } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "../contract.ts";
import { NOBODY_SIGNED_IN, Trouble } from "../engine/trouble.ts";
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

/** Two repositories, a loop that ran in both, and the card. */
async function signedOut() {
	const factory = await world.factory([], [SHOP, BOOKS]);
	await waiting(factory, 0);
	signedInAgain(false);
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
}

it("asks once for the whole factory, counts as waiting, and goes when GitHub answers again", async () => {
	const { factory, card } = await signedOut();
	assert.match(
		textOf(card),
		/^Nobody is signed in to GitHub on the factory's machine, so nothing goes on\.\n\n.*`gh auth login`/,
	);
	await waiting(factory, 1);

	signedInAgain(true);
	await world.ran(factory, "code");
	await world.cards(0);
	await waiting(factory, 0);
});

it("looks again when somebody says so, and says first that it did when nothing is better", async () => {
	const { factory, card } = await signedOut();
	await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: true }, ctx));
	await world.settle(card.request, "Look again");
	const [next] = await world.cards(1);
	assert.notEqual(next!.request, card.request);
	assert.match(textOf(next!), /^Looked again at \d\d:\d\d .+, and still: nobody is signed in to GitHub/);
});

it("looks again for own words, which have nothing else to do there", async () => {
	const { factory, card } = await signedOut();
	await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: true }, ctx));
	await world.as(async (ctx) =>
		(await ctx.get(Request, { request: card.request })).answer!({ answer: { words: "I signed in." } }, ctx),
	);
	const [next] = await world.cards(1);
	assert.notEqual(next!.request, card.request);
	assert.match(textOf(next!), /^Looked again at /);
});

it("asks nobody twice who declined, until it worked in between", async () => {
	const { factory, card } = await signedOut();
	await world.settle(card.request, undefined);
	await waiting(factory, 0);
	await failedIn(factory, SHOP);
	await world.cards(0);

	signedInAgain(true);
	await world.ran(factory, "code");
	signedInAgain(false);
	await failedIn(factory, SHOP);
	await world.cards(1);
});

it("comes from the check of a repository, too, and never from another failure", async () => {
	const factory = await world.factory([]);
	world.says({ trouble: { text: "GitHub said: 500", retry: true } });
	await failedIn(factory, SHOP);
	await world.cards(0);
	world.engine.warnings = new Trouble(NOBODY_SIGNED_IN);
	await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	await world.cards(1);
	world.engine.warnings = [];
	await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	await world.cards(0);
});
