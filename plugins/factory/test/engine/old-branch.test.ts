// A pull request whose setup fails on its own branch only: nobody could run its tests, so it is repaired first.
import assert from "node:assert/strict";
import { it } from "node:test";
import { MOST_ROUNDS } from "../../engine/case-repairs.ts";
import { kinds, Shop } from "./shop.ts";

it("a repair comes before the review where the setup fails on that branch only, and is told why", async (t) => {
	const shop = new Shop(t);
	const pull = shop.addPull();
	await shop.tick("review");
	const setupFails = "Its setup fails, and works on main: merge main into it first.";
	await shop.finish("review", 12, null, { ended: "failed", setupFails });
	assert.deepEqual([shop.item(12).state, shop.item(12).tries, shop.writes], ["findings", 0, []]);
	assert.match(shop.item(12).note, /^Its setup fails, though not on the branch it goes to/);
	assert.equal((await shop.tick("review")).actions.length, 0, "nobody reviews it meanwhile");

	const [start] = (await shop.tick("ship")).actions;
	assert.ok(start?.type === "start");
	assert.deepEqual(start.facts.problems, [setupFails]);

	await shop.finish("ship", 12, { answers: [] });
	assert.deepEqual(
		[shop.item(12).state, shop.item(12).tries],
		["fixing", 1],
		"without a new commit it is tried again",
	);
	shop.push(pull);
	await shop.finish("ship", 12, { answers: [] });
	assert.deepEqual([shop.item(12).state, shop.item(12).setupFails], ["found", null]);
	assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
});

const BROKE_IT = "Its setup fails, and works on main: it broke that itself.";

it("a setup that had only failed by chance goes back to its review, without a repair for nothing", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, null, { ended: "failed", setupFails: BROKE_IT });
	const [start] = (await shop.tick("ship")).actions;
	assert.ok(start?.type === "start");
	assert.equal(start.facts.only_setup, true);
	await shop.finish("ship", 12, null, { setupWorks: true });
	assert.deepEqual([shop.item(12).state, shop.item(12).setupFails, shop.item(12).tries], ["found", null, 0]);
	assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
});

it("a setup that fails by chance again and again steps aside, and goes in no circle", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	let reviews = 0;
	for (; reviews < 9 && !(reviews > 0 && shop.item(12).state === "aside"); reviews += 1) {
		await shop.tick("review");
		await shop.finish("review", 12, null, { ended: "failed", setupFails: BROKE_IT });
		await shop.tick("ship");
		if (shop.item(12).state === "fixing") await shop.finish("ship", 12, null, { setupWorks: true });
	}
	assert.deepEqual([shop.item(12).state, reviews], ["aside", 2]);
	assert.match(shop.item(12).note, /^Its setup failed once more before its review, and its repair changed nothing/);
});

it("a repair with something else to do is no repair for the setup alone", async (t) => {
	const shop = new Shop(t);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, null, { ended: "failed", setupFails: BROKE_IT });
	pull.mergeable = "CONFLICTING";
	const [start] = (await shop.tick("ship")).actions;
	assert.ok(start?.type === "start");
	assert.equal(start.facts.only_setup, undefined);
	assert.deepEqual(start.facts.problems, ["It conflicts with main.", BROKE_IT]);
});

it("a second try begins although the setup works in the folder by now: a repair may lie there that nobody pushed", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, null, { ended: "failed", setupFails: BROKE_IT });
	await shop.tick("ship");
	const [again] = (await shop.finish("ship", 12, null, { ended: "failed" })).actions;
	assert.ok(again?.type === "start");
	assert.deepEqual([shop.item(12).tries, again.facts.only_setup], [1, undefined]);
});

it("a setup that fails after each of all its repairs ends with the sentence about the rounds", async (t) => {
	const shop = new Shop(t);
	const pull = shop.addPull();
	for (let round = 0; round <= MOST_ROUNDS; round += 1) {
		await shop.tick("review");
		await shop.finish("review", 12, null, { ended: "failed", setupFails: BROKE_IT });
		await shop.tick("ship");
		if (shop.item(12).state !== "fixing") break;
		shop.push(pull, String(round + 3).repeat(40));
		await shop.finish("ship", 12, { answers: [] });
	}
	assert.equal(shop.item(12).state, "aside");
	assert.match(shop.item(12).note, new RegExp(`^After ${MOST_ROUNDS} rounds of repairs it still isn't ready`));
});
