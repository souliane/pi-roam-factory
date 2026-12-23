// The default branch after a merge: when its checks fail, one card asks, and nothing new is merged.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { kinds, PASS, Shop } from "./shop.ts";

const RED = "red-bbbbbbb";

/** #12 was merged by itself, and #13 is reviewed and ready. */
async function afterAMerge(test: TestContext): Promise<Shop> {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, PASS);
	await shop.tick("ship");
	assert.equal(shop.item(12).state, "merged");

	shop.addPull({ number: 13, headRefName: "factory/8-another" });
	await shop.tick("review");
	await shop.finish("review", 13, PASS);
	return shop;
}

describe("a red default branch", () => {
	it("is asked about once, and nothing is merged until it is green", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");

		t.assert.snapshot((await shop.tick("code")).actions);
		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(13).note, "The review passed. Not merged yet: the checks of main fail.");

		shop.setMain("PENDING", "c".repeat(40));
		assert.deepEqual(kinds(await shop.tick("code")), [], "running checks say nothing yet");
		await shop.tick("ship");
		assert.equal(shop.item(13).state, "ready");

		shop.setMain("SUCCESS", "c".repeat(40));
		assert.deepEqual(kinds(await shop.tick("code")), ["withdraw"]);
		assert.equal(shop.item(RED).note, "It is green again.");
		await shop.tick("ship");
		assert.equal(shop.item(13).state, "merged");
	});

	it("is repaired only after a yes, and the repair may be merged", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");
		await shop.tick("code");

		const [start] = (await shop.answer("code", RED, "stuck", "Let an agent repair it")).actions;
		assert.ok(start?.type === "start");
		assert.deepEqual([start.task, start.branch], ["code", "factory/red-bbbbbbb"]);
		assert.match(String(start.facts.body), /- test https:\/\/ci\.example\/1$/);

		shop.branches.add("factory/red-bbbbbbb");
		await shop.finish("code", RED, { kind: "pull request", title: "Round the total", text: "It was cut." });
		await shop.tick("review");
		await shop.finish("review", 14, PASS);
		await shop.tick("ship");

		assert.equal(shop.item(14).state, "merged");
		assert.equal(shop.item(13).state, "ready");
	});

	it("stays as it is after a no, and holds the merges all the same", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");
		await shop.tick("code");
		await shop.answer("code", RED, "stuck", "Leave it");
		shop.setMain("FAILURE", "c".repeat(40));

		assert.deepEqual(kinds(await shop.tick("code")), []);
		await shop.tick("ship");
		assert.equal(shop.item(13).state, "ready");
	});

	it("is asked about again when it was green in between", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");
		await shop.tick("code");
		shop.setMain("SUCCESS");
		await shop.tick("code");
		shop.setMain("FAILURE", "c".repeat(40));

		assert.deepEqual(kinds(await shop.tick("code")), ["ask"]);
	});

	it("takes the merge card of another pull request back", async (t) => {
		const shop = await afterAMerge(t);
		shop.settings = { ...shop.settings, merge: "ask" };
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		shop.setMain("FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), ["withdraw"]);
	});
});
