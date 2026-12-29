// With a pull request's worth of finished work waiting, nothing new is begun.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { OurShop } from "./our-shop.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { BUILT, PASSED, PublicShop } from "./public-shop.ts";
import { type Shop, startOf } from "./shop.ts";

const FULL = /^Waits until some of what is finished is merged: (\d+) wait, a pull request full\.$/;
const FOUR = [20, 21, 22, 23];

/** The issues for which an agent began. */
const begun = ({ actions }: TickOutput) => actions.flatMap((each) => (each.type === "start" ? [each.key] : []));

/** An issue the factory hasn't seen, and what Coding does about it. */
function wish(shop: Shop, number: number): Promise<TickOutput> {
	shop.addIssue({ number, title: `Wish ${number}` });
	return shop.tick("code");
}

/** #12 is a draft of the factory's, and `waiting` finished pieces wait here. */
async function behindADraft(test: TestContext, waiting: readonly number[]): Promise<OurShop> {
	const shop = new OurShop(test);
	await shop.passes(7, "Add a gift card");
	shop.newest.isDraft = true;
	shop.newest.mergeStateStatus = "DRAFT";
	for (const number of waiting) await shop.passes(number, `Wish ${number}`);
	return shop;
}

describe("a full line", () => {
	it("lets nothing new begin while five wait, says why, and lets what is at work go on", async (t) => {
		const shop = await behindADraft(t, FOUR);
		assert.deepEqual(begun(await wish(shop, 30)), ["acme/shop#30"], "four are not full");
		await shop.passes(24, "Wish 24");

		assert.deepEqual(begun(await wish(shop, 31)), []);
		assert.equal(FULL.exec(shop.item(31).note)?.[1], "5");

		await shop.finish("code", 30, { ...BUILT, title: "Wish 30" });
		assert.equal(startOf(await shop.tick("review")).task, "review");
	});

	it("is passed by what a person wants first", async (t) => {
		const shop = await behindADraft(t, [...FOUR, 24]);
		await wish(shop, 31);
		shop.first = ["acme/shop#31"];
		assert.deepEqual(begun(await shop.tick("code")), ["acme/shop#31"]);
	});

	it("begins the next one by itself once some of it is merged", async (t) => {
		const shop = await behindADraft(t, [...FOUR, 24]);
		assert.deepEqual(begun(await wish(shop, 31)), []);

		shop.newest.ended = "merged";
		await shop.tick("review");
		await shop.tick("ship");
		assert.deepEqual(begun(await shop.tick("code")), ["acme/shop#31"]);
	});

	it("doesn't count what is on hold", async (t) => {
		const shop = await behindADraft(t, [...FOUR, 24]);
		shop.onHold = ["acme/shop#24"];
		assert.deepEqual(begun(await wish(shop, 31)), ["acme/shop#31"]);
	});

	it("leaves an issue its own sentence where it is on hold, or somebody without write access wrote it", async (t) => {
		const shop = await behindADraft(t, [...FOUR, 24]);
		shop.addIssue({ number: 31, title: "Wish 31" });
		shop.onHold = ["acme/shop#31"];
		shop.addIssue({ number: 32, title: "Wish 32", ...by(OUTSIDER, "Please.") });
		assert.deepEqual(begun(await shop.tick("code")), []);

		assert.equal(shop.item(31).note, "On hold, until somebody lets it go on.");
		assert.equal(shop.item(32).note, "Someone without write access wrote this: may an agent work on it?");
	});

	it("says first that Coding is switched off, where it is", async (t) => {
		const shop = await behindADraft(t, [...FOUR, 24]);
		shop.loopsOn = ["review", "ship"];
		shop.loopIsOn = false;
		await wish(shop, 31);
		assert.equal(shop.item(31).note, "Waits, since Coding is switched off.");
	});

	it("lets the repair of a red default branch begin", async (t) => {
		const shop = await behindADraft(t, [...FOUR, 24]);
		shop.setMain("FAILURE");
		assert.equal(startOf(await shop.tick("code")).branch, "factory/red-bbbbbbb");
	});

	it("doesn't count the pull request that is open in a private repository", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		shop.setChecks(shop.newest, "SUCCESS");
		await shop.tick("review");
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "asked-to-merge");
		for (const number of FOUR) await shop.passes(number, `Wish ${number}`);
		assert.deepEqual(begun(await wish(shop, 31)), ["acme/shop#31"]);
	});
});

/** In a public repository, `count` pull requests of the factory's have the card “Merge?”. Their keys. */
async function cards(shop: PublicShop, count: number): Promise<readonly string[]> {
	for (let number = 20; number < 20 + count; number += 1) {
		shop.written = `wish ${number}`;
		await wish(shop, number);
		await shop.finish("code", number, { ...BUILT, title: `Wish ${number}` });
		await shop.tick("review");
		await shop.finish("review", number, PASSED);
		await shop.tick("ship");
		await shop.tick("ship");
	}
	const asked = shop.items.filter(({ state }) => state === "asked-to-merge").map(({ key }) => key);
	assert.equal(asked.length, count);
	return asked;
}

describe("a public repository with cards that ask “Merge?”", () => {
	it("counts them: with five open, nothing new is begun", async (t) => {
		const shop = new PublicShop(t);
		await cards(shop, 5);
		assert.deepEqual(begun(await wish(shop, 31)), []);
		assert.equal(FULL.exec(shop.item(31).note)?.[1], "5");
	});

	it("begins with four, with one of five on hold, and with one of five merged", async (t) => {
		const shop = new PublicShop(t);
		const [first] = await cards(shop, 5);
		shop.onHold = [first ?? ""];
		assert.deepEqual(begun(await wish(shop, 31)), ["acme/shop#31"]);

		shop.onHold = [];
		assert.deepEqual(begun(await wish(shop, 32)), []);
		// Merged on GitHub, and Shipping hasn't seen that yet.
		for (const pull of [...shop.pulls.values()].slice(-1)) pull.ended = "merged";
		assert.deepEqual(begun(await shop.tick("code")), ["acme/shop#32"]);
	});
});
