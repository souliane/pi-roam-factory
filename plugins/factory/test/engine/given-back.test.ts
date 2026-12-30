// A piece whose agent never began, since the factory moved: it is as it was before, so it is given out by the same rules, and
// nothing of that is counted.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { asBeforeItsStart } from "../../engine/after.ts";
import type { Item } from "../../engine/shapes.ts";
import { OWNER, type PlayedPull } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

function ours(test: TestContext, merge: "ask" | "by-itself" = "by-itself"): { shop: Shop; pull: PlayedPull } {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge };
	return { shop, pull: shop.addPull() };
}

/** What the start of its agent left on it; only when it began is another matter. */
const left = ({ since: _since, ...item }: Item) => item;

function givenBack(shop: Shop): void {
	shop.items = shop.items.map(asBeforeItsStart);
}

/** Given back and given out again, some times: always the same. */
async function movesOften(shop: Shop, loop: "code" | "review" | "ship", work: number): Promise<void> {
	const before = left(shop.item(work));
	for (let moves = 1; moves <= 7; moves += 1) {
		givenBack(shop);
		assert.deepEqual(kinds(await shop.tick(loop)), ["start"], `move ${moves}`);
		assert.deepEqual(left(shop.item(work)), before);
	}
}

function pushed(shop: Shop, pull: PlayedPull, nth: number): void {
	pull.headRefOid = String(nth).padStart(40, "c");
	shop.setChecks(pull, "SUCCESS");
}

/** Its checks turn red after each review that passed; the last repair is given out and only waits. */
async function repairs(shop: Shop, pull: PlayedPull, count: number): Promise<void> {
	for (let nth = 1; nth <= count; nth += 1) {
		await shop.tick("review");
		if (shop.item(12).state === "reviewing") await shop.finish("review", 12, PASS);
		shop.setChecks(pull, "FAILURE");
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"], `repair ${nth}`);
		if (nth === count) return;
		pushed(shop, pull, nth);
		await shop.finish("ship", 12, { answers: [] });
	}
}

describe("a piece whose agent never began", () => {
	it("is built and reviewed as if it had never been given out", async (t) => {
		const built = new Shop(t);
		built.addIssue({ number: 7 });
		await built.tick("code");
		assert.equal(built.item(7).state, "building");
		await movesOften(built, "code", 7);
		const { shop } = ours(t);
		await shop.tick("review");
		await movesOften(shop, "review", 12);
	});

	it("is repaired as if it had never been given out, also the sixth time", async (t) => {
		for (const count of [1, 6]) {
			const { shop, pull } = ours(t);
			await repairs(shop, pull, count);
			assert.equal(shop.item(12).repairs, count);
			await movesOften(shop, "ship", 12);
		}
	});

	it("costs a repair of a mere conflict no round, however often it moves", async (t) => {
		const { shop, pull } = ours(t);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		pull.mergeable = "CONFLICTING";
		pull.mergeStateStatus = "DIRTY";
		await shop.tick("ship");
		const { state, rounds, repairs: all, conflictRepairs } = shop.item(12);
		assert.deepEqual([state, rounds, all, conflictRepairs], ["fixing", 0, 0, 1]);
		await movesOften(shop, "ship", 12);
	});

	it("still has a person's words, also where somebody pushes before the next look", async (t) => {
		const { shop, pull } = ours(t, "ask");
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		const words = "Round the total down.";
		await shop.tick("ship", { answers: [{ key: "acme/shop#12", card: "merge", answer: "", words }] });
		assert.deepEqual([shop.item(12).state, shop.item(12).sentBack], ["fixing", "given"]);
		await movesOften(shop, "ship", 12);

		givenBack(shop);
		pull.headRefOid = "d".repeat(40);
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).sentBack, shop.item(12).tries], ["waiting", 0]);
	});

	it("still answers a new comment on a line after five rounds", async (t) => {
		const { shop, pull } = ours(t);
		for (let nth = 1; nth <= 5; nth += 1) {
			await shop.tick("review");
			await shop.finish("review", 12, CHANGES);
			assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
			pushed(shop, pull, nth);
			await shop.finish("ship", 12, { answers: [] });
		}
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		shop.comment(pull, OWNER, "Please round it to cents.");
		if (shop.item(12).state !== "fixing") await shop.tick("ship");
		assert.equal(shop.item(12).state, "fixing");
		await movesOften(shop, "ship", 12);
	});
});
