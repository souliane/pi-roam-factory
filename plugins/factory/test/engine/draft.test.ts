// What the Board says of a draft: that nothing goes on with it, and what waits behind it.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { OurShop } from "./our-shop.ts";
import { by, COLLEAGUE, OWNER, type PlayedPull } from "./played-github.ts";
import { BUILT, PASSED, PublicShop } from "./public-shop.ts";
import { CHANGES, startOf } from "./shop.ts";

const SHORT = "A draft, so nothing goes on with it until it is marked ready for review on GitHub.";
const ONE =
	"A draft, so nothing goes on with it. 1 finished piece waits behind it. Mark it ready for review on GitHub, or put it on hold here and it goes on without it.";
const THREE =
	"A draft, so nothing goes on with it. 3 finished pieces wait behind it. Mark it ready for review on GitHub, or put it on hold here and they go on without it.";
const ON_HOLD = "On hold, until somebody lets it go on.";

function makeDraft(pull: PlayedPull): void {
	pull.isDraft = true;
	pull.mergeStateStatus = "DRAFT";
}

/** #12 is the factory's and passed its review, and `waiting` finished pieces wait here. */
async function open(test: TestContext, waiting: readonly number[] = [8, 9, 10]): Promise<OurShop> {
	const shop = new OurShop(test);
	await shop.passes(7, "Add a gift card");
	for (const number of waiting) await shop.passes(number, `Wish ${number}`);
	await shop.tick("ship");
	return shop;
}

/** The pull request that a public repository got for #7. */
async function sent(test: TestContext): Promise<{ shop: PublicShop; pull: PlayedPull }> {
	const shop = new PublicShop(test);
	await shop.build();
	await shop.tick("review");
	await shop.finish("review", 7, PASSED);
	await shop.tick("ship");
	const [pull] = [...shop.pulls.values()];
	return { shop, pull: pull! };
}

/** How #12 is a draft in each state that waits for something. */
const DRAFTS: Readonly<Record<string, (shop: OurShop) => Promise<unknown>>> = {
	ready: async (shop) => {
		makeDraft(shop.newest);
		await shop.tick("ship");
	},
	found: async (shop) => {
		shop.push(shop.newest);
		makeDraft(shop.newest);
		await shop.tick("review");
	},
	findings: async (shop) => {
		shop.push(shop.newest);
		await shop.tick("review");
		makeDraft(shop.newest);
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");
	},
};

const WAITING: readonly (readonly [readonly number[], string])[] = [
	[[], SHORT],
	[[8], ONE],
	[[8, 9, 10], THREE],
];

describe("a draft of the factory's in a private repository", () => {
	for (const [state, draft] of Object.entries(DRAFTS))
		for (const [waiting, note] of WAITING)
			it(`says in the state ${state}, with ${waiting.length} finished behind it, how it goes on`, async (t) => {
				const shop = await open(t, waiting);
				await draft(shop);
				assert.deepEqual([shop.item(12).state, shop.item(12).note], [state, note]);
			});

	it("doesn't count a finished piece that is on hold", async (t) => {
		const shop = await open(t);
		shop.onHold = ["acme/shop#9", "acme/shop#10"];
		await DRAFTS.ready!(shop);
		assert.equal(shop.item(12).note, ONE);
	});

	it("says that it is on hold once it is, and the others go out", async (t) => {
		const shop = await open(t);
		await DRAFTS.findings!(shop);
		shop.onHold = ["acme/shop#12"];
		await shop.tick("ship");
		assert.equal(shop.item(12).note, ON_HOLD);
		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["proposed", 2]);
	});

	it("is repaired once it is marked ready for review, and says so", async (t) => {
		const shop = await open(t);
		await DRAFTS.findings!(shop);
		shop.newest.isDraft = false;
		shop.newest.mergeStateStatus = "CLEAN";
		assert.equal(startOf(await shop.tick("ship")).task, "ship");
		assert.equal(shop.item(12).note, "An agent repairs it.");
	});

	it("holds nobody up with a comment that a person has to resolve, and doesn't say so", async (t) => {
		const shop = await open(t);
		shop.comment(shop.newest, OWNER, "Merge this once the prices are in.");
		shop.comment(shop.newest, OWNER, "It waits for them.\n\n<!-- factory:answer -->");
		await DRAFTS.ready!(shop);
		assert.equal(shop.item(12).note, SHORT);
		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["proposed", 2]);
	});
});

describe("a draft that nothing waits behind", () => {
	it("is somebody else's, however much waits behind one of the factory's", async (t) => {
		const shop = await open(t);
		shop.addPull({ number: 30, isDraft: true, ...by(COLLEAGUE), headRefName: "voucher" });
		await shop.tick("review");
		assert.equal(shop.item(30).note, SHORT);
	});

	it("is in a public repository, where each piece goes out by itself", async (t) => {
		const { shop, pull } = await sent(t);
		makeDraft(pull);
		shop.addIssue({ number: 8, title: "Round the total" });
		await shop.tick("code");
		await shop.finish("code", 8, { ...BUILT, title: "Round the total" });
		await shop.tick("review");
		await shop.finish("review", 8, PASSED);
		await shop.tick("ship");
		assert.equal(shop.item(pull.number).note, SHORT);
	});

	it("promises no review of a repair that a public repository still has to read here", async (t) => {
		const { shop, pull } = await sent(t);
		shop.comment(pull, OWNER, "Name it “total”.");
		await shop.tick("ship");
		await shop.tick("ship");
		shop.written = "two";
		await shop.finish("ship", pull.number, { answers: [] });
		makeDraft(pull);
		await shop.tick("review");
		const { state, note } = shop.item(pull.number);
		assert.deepEqual([state, note], ["built", SHORT]);
	});
});
