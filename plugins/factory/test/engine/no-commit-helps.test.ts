// What no commit can repair: it holds nothing up, stands where a person sees it, and starts no repair a second time.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

/** Our pull request #12 with a review of its head. */
async function reviewed(test: ConstructorParameters<typeof Shop>[0], report: Readonly<Record<string, unknown>>) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, report);
	return { shop, pull };
}

describe("what no commit can repair", () => {
	it("holds no merge up: it stands in the review and on the card", async (t) => {
		const words = { text: "The description still asks reviewers for a pass.", blocking: false, for_person: true };
		const { shop, pull } = await reviewed(t, { ...PASS, findings: [words] });
		assert.equal(shop.item(12).state, "ready");
		assert.equal(pull.reviewThreads.nodes.length, 0);
		assert.match(String(shop.writes[0]?.body), /For a person, since no commit can do it:\n\n- The description/);

		const [ask] = (await shop.tick("ship")).actions;
		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /\n\nFor you, since no commit can do it: The description still asks/);
	});

	it("starts no second repair of the same commit: a card asks", async (t) => {
		const { shop } = await reviewed(t, CHANGES);
		const answers = [{ thread: "thread-1", text: "I can't change the description." }];
		await shop.tick("ship");
		await shop.finish("ship", 12, { answers });
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.match(shop.item(12).note, /^Its repair left the commit as it was, and the review wants the same again/);
		assert.deepEqual(kinds(await shop.answer("ship", 12, "stuck", "Try again")), ["start"]);
	});

	it("is no reason to hold it up: such a report starts another review", async (t) => {
		const words = { text: "The description asks for a pass.", blocking: true, for_person: true };
		const { shop } = await reviewed(t, { ...CHANGES, findings: [words] });

		assert.deepEqual(shop.writes, []);
		assert.equal(shop.item(12).state, "reviewing");
	});
});
