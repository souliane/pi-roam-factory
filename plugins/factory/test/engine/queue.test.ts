// How long a queue of sessions a repository gets: ten for each loop. How many of them work at once is the plugin's to say.
import assert from "node:assert/strict";
import { it } from "node:test";
import { CHANGES, kinds, Shop } from "./shop.ts";

it("starts no more than ten sessions for a repository, so that no long queue is begun", async (t) => {
	const shop = new Shop(t);
	shop.addWishes(11);

	assert.deepEqual(
		kinds(await shop.tick("code")),
		Array.from({ length: 10 }, () => "start"),
	);
	assert.equal(shop.item(30).note, "Waits for a free agent.");

	shop.addPull({ headRefName: "factory/20-wish-20" });
	assert.deepEqual(kinds(await shop.finish("code", 20)), ["start"]);
});

it("starts a review though ten builds work or wait: what is nearest to its end is not held back", async (t) => {
	const shop = new Shop(t);
	shop.addWishes(10);
	await shop.tick("code");
	shop.addPull();

	assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
});

it("holds up nothing for ten agents that wait for a person's answer", async (t) => {
	const shop = new Shop(t);
	shop.addWishes(11);
	await shop.tick("code");
	assert.equal(shop.item(30).note, "Waits for a free agent.");

	shop.room = { asking: shop.items.filter(({ state }) => state === "building").map(({ key }) => key) };

	assert.deepEqual(kinds(await shop.tick("code")), ["start"]);
	assert.equal(shop.item(30).state, "building");
});

it("makes no more folders than the disk has room for, and says so with the figure", async (t) => {
	const shop = new Shop(t);
	shop.addWishes(5);
	shop.room = { folders: { most: 3, why: "6.0 GB of disk free" } };

	assert.deepEqual(kinds(await shop.tick("code")), ["start", "start", "start"]);
	const waiting = shop.items.filter(({ state }) => state === "found");
	assert.deepEqual(
		waiting.map(({ note }) => note),
		["Waits for room on the disk: 6.0 GB of disk free.", "Waits for room on the disk: 6.0 GB of disk free."],
	);

	shop.room = { folders: { most: 2, why: "20.0 GB of disk free" } };
	assert.deepEqual(kinds(await shop.tick("code")), ["start", "start"]);
});

it("repairs nothing without room for its folder", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	shop.room = { folders: { most: 0, why: "2.0 GB of disk free" } };

	assert.deepEqual(kinds(await shop.tick("ship")), []);
	assert.equal(shop.item(12).note, "Something is to be repaired. Waits for room on the disk: 2.0 GB of disk free.");
});
