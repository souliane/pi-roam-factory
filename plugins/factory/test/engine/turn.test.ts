// What a person says about the turn of a piece of work: before all other, or not now.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const KEY = "acme/shop#7";
const PULL = "acme/shop#12";
const HELD = "On hold, until somebody lets it go on.";

describe("on hold", () => {
	it("begins nothing for an issue, also by hand, and goes on once it is let", async (t) => {
		const shop = new Shop(t);
		shop.addIssue();
		shop.onHold = [KEY];
		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.deepEqual([shop.item(7).state, shop.item(7).note], ["found", HELD]);

		shop.onHold = [];
		assert.deepEqual(kinds(await shop.tick("code")), ["start"]);
	});

	it("lets the session at work hand in what it built, and begins no review of it", async (t) => {
		const shop = new Shop(t);
		shop.addIssue();
		await shop.tick("code");
		shop.onHold = [KEY, PULL];
		shop.addPull();
		await shop.finish("code", 7);
		assert.equal(shop.item(7).state, "proposed");
		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(12).note, HELD);
	});

	it("neither repairs what a review found", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		await shop.tick("review");
		shop.onHold = [PULL];
		await shop.finish("review", 12, CHANGES);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.deepEqual([shop.item(12).state, shop.item(12).note], ["findings", HELD]);
	});

	it("nor merges by itself or asks, but an answer to a card that was open counts", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		shop.onHold = [PULL];
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(pull.ended, null);

		shop.onHold = [];
		shop.settings = { ...shop.settings, merge: "ask" };
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		shop.onHold = [PULL];
		assert.deepEqual(kinds(await shop.tick("ship")), [], "the card stays open");
		await shop.answer("ship", 12, "merge", "Merge");
		assert.equal(pull.ended, "merged");
	});
});

it("what a person wants first gets the free agent, though it is the newest", async (t) => {
	const shop = new Shop(t);
	shop.settings = { ...shop.settings, agents: 1 };
	shop.addIssue();
	shop.addIssue({ number: 8, title: "Sell books" });
	shop.addIssue({ number: 9, title: "Sell pens" });
	shop.first = ["acme/shop#9"];

	const { actions } = await shop.tick("code");

	assert.deepEqual(
		actions.map(({ key }) => key),
		["acme/shop#9"],
	);
});
