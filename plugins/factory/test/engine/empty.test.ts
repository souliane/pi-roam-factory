// A pull request of ours that changes nothing any more: nobody reads, repairs or merges it, and one card asks to close it.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { ANSWER } from "../../engine/marks.ts";
import { by, OWNER } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop, startOf } from "./shop.ts";

/** Our #12, whose repair took back all of it. */
async function emptied(test: TestContext) {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	await shop.tick("ship");
	shop.push(pull);
	pull.changedFiles = 0;
	pull.comments.nodes.push({
		...by(OWNER, `The shop has gift cards already.\n\n${ANSWER}`),
		createdAt: "2026-12-22T12:00:00Z",
	});
	const { actions } = await shop.finish("ship", 12, { answers: [] });
	return { shop, pull, actions };
}

describe("a pull request that changes nothing any more", () => {
	it("starts no agent, and one card asks to close it, which a yes does", async (t) => {
		const { shop, pull, actions } = await emptied(t);
		assert.equal(shop.item(12).state, "stuck");
		const [card] = actions;
		assert.ok(card?.type === "ask");
		assert.match(
			card.text,
			/changes nothing any more\. Close it\? [^\n]*Closing it leaves its issue or ticket open, and the factory doesn't go on with that by itself\.\n\nThe last answer on it: The shop has gift cards/,
		);
		assert.deepEqual(card.choices, ["Close it", "Leave it"]);
		for (const other of ["review", "ship", "ship"] as const) assert.deepEqual(kinds(await shop.tick(other)), []);

		await shop.answer("ship", 12, "stuck", "Close it");
		assert.deepEqual([shop.item(12).state, pull.ended], ["closed", "closed"]);
	});

	it("isn't reviewed", async (t) => {
		const shop = new Shop(t);
		shop.addPull({ changedFiles: 0 });
		assert.deepEqual([kinds(await shop.tick("review")), shop.item(12).state], [["ask"], "stuck"]);
	});

	it("isn't merged by itself, also when it passed and turned empty later", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		pull.changedFiles = 0;
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, pull.ended], ["stuck", null]);
	});

	it("stays open after a no, and goes on when something is pushed to it", async (t) => {
		const { shop, pull } = await emptied(t);
		await shop.answer("ship", 12, "stuck", "Leave it");
		assert.deepEqual([shop.item(12).state, pull.ended], ["declined", null]);
		shop.push(pull, "3".repeat(40));
		pull.changedFiles = 2;
		assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	});

	it("goes to an agent with what a person writes on the card, and isn't closed for it", async (t) => {
		const { shop, pull } = await emptied(t);
		const answers = [
			{ key: "acme/shop#12", card: "stuck", answer: "", words: "Sell them in dollars, too." },
		] as const;
		const { task, facts } = startOf(await shop.tick("ship", { answers }));
		assert.deepEqual([task, pull.ended, shop.item(12).state], ["ship", null, "fixing"]);
		assert.match(JSON.stringify(facts), /Sell them in dollars/);
	});
});
