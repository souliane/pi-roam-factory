// What a further repair of a pull request is asked for.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { OWNER } from "./played-github.ts";
import { CHANGES, Shop, startOf } from "./shop.ts";

const ANSWERED = "Not changed: the shop has no empty cart.\n\n<!-- factory:answer -->";

/** Our #12, whose review found something. */
async function reviewed(test: TestContext) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	return { shop, pull };
}

describe("a further repair", () => {
	it("is asked again only for what still waits for an answer, and its review sees all of it", async (t) => {
		const { shop, pull } = await reviewed(t);
		shop.comment(pull, OWNER, "Name it “total”.", "old");
		shop.comment(pull, OWNER, ANSWERED, "old");
		shop.comment(pull, OWNER, "Round it, too.", "new");
		const asked = async (loop: "review" | "ship") => {
			const { facts } = startOf(await shop.tick(loop));
			return (facts.findings as { thread: string }[]).map(({ thread }) => thread);
		};
		assert.deepEqual(await asked("ship"), ["thread-1", "new"]);
		shop.push(pull);
		await shop.finish("ship", 12);
		assert.ok((await asked("review")).includes("old"));
	});

	it("tries a last time in another way, and that counts among its repairs", async (t) => {
		const { shop } = await reviewed(t);
		const { repairs } = shop.item(12);
		shop.items = shop.items.map((item) => ({
			...item,
			state: "aside",
			secondTries: 2,
			whyAside: "Its checks fail.",
		}));
		const { task, facts } = startOf(await shop.tick("ship"));
		assert.deepEqual([task, facts.last_try, facts.earlier_try_ended], ["ship", true, "Its checks fail."]);
		assert.deepEqual([shop.item(12).secondTries, shop.item(12).repairs], [3, repairs + 1]);
	});
});
