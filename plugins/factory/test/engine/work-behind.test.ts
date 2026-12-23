// What a pull request was opened for is done when that is merged, not at the next look of another loop.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nodes } from "./played-github.ts";
import { PASS, Shop } from "./shop.ts";

const SEVEN = { number: 7, repository: { nameWithOwner: "acme/shop" } };

describe("a merge", () => {
	it("ends the issue it was opened for in the same moment, whoever merged it", async (t) => {
		for (const isOurs of [true, false]) {
			const shop = new Shop(t);
			shop.settings = { ...shop.settings, merge: "by-itself" };
			shop.addIssue();
			await shop.tick("code");
			const pull = shop.addPull();
			await shop.finish("code", 7);
			assert.equal(shop.item(7).state, "proposed");
			await shop.tick("review");
			await shop.finish("review", 12, PASS);
			if (!isOurs) pull.ended = "merged";

			const { steps } = await shop.tick("ship");

			assert.deepEqual(
				[shop.item(12).state, shop.item(7).state, shop.item(7).note],
				["merged", "merged", "Merged."],
			);
			assert.equal(steps.filter(({ key, to }) => key === "acme/shop#7" && to === "merged").length, 1);
			await shop.tick("code");
			assert.equal(shop.item(7).state, "merged");
		}
	});

	it("ends no issue that another open pull request is for, too", async (t) => {
		const shop = new Shop(t);
		shop.addIssue();
		await shop.tick("code");
		const pull = shop.addPull();
		shop.addPull({
			number: 13,
			headRefName: "theirs",
			url: "https://github.com/acme/shop/pull/13",
			closingIssuesReferences: nodes(SEVEN),
		});
		await shop.finish("code", 7);
		await shop.tick("review");
		pull.ended = "merged";
		await shop.tick("review");
		assert.deepEqual([shop.item(12).state, shop.item(7).state], ["merged", "proposed"]);
	});

	it("ends the issue that a person's own pull request closes, handed over by the label", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addIssue();
		shop.addPull({
			headRefName: "mine",
			labels: nodes({ name: "factory" }),
			closingIssuesReferences: nodes(SEVEN),
		});
		await shop.tick("code");
		assert.equal(shop.item(7).state, "proposed");
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(7).state], ["merged", "merged"]);
	});
});
