// What no commit can repair: it holds nothing up, stands where a person sees it, and starts no repair a second time.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COLLEAGUE, OUTSIDER, OWNER } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop, startOf } from "./shop.ts";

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

	it("starts no second repair of the same commit: it steps aside", async (t) => {
		const { shop } = await reviewed(t, CHANGES);
		const answers = [{ thread: "thread-1", text: "I can't change the description." }];
		await shop.tick("ship");
		await shop.finish("ship", 12, { answers });
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.match(shop.item(12).note, /^Its repair left the commit as it was, and the review wants the same again/);
	});

	it("is no reason to hold it up: such a report starts another review", async (t) => {
		const words = { text: "The description asks for a pass.", blocking: true, for_person: true };
		const { shop } = await reviewed(t, { ...CHANGES, findings: [words] });

		assert.deepEqual(shop.writes, []);
		assert.equal(shop.item(12).state, "reviewing");
	});
});

describe("what somebody says after a repair that only answered", () => {
	/** Our #12: its repair changed nothing and said why, and the review after that passed. `during`: while that was at work. */
	async function answered(
		test: ConstructorParameters<typeof Shop>[0],
		during: (both: Awaited<ReturnType<typeof reviewed>>) => void = () => {},
	) {
		const both = await reviewed(test, CHANGES);
		await both.shop.tick("ship");
		await both.shop.finish("ship", 12, { answers: [{ thread: "thread-1", text: "It can't be empty." }] });
		await both.shop.tick("review");
		during(both);
		await both.shop.finish("review", 12, PASS);
		return both;
	}

	const WORD = "Round it to cents, please.";

	for (const who of [OWNER, COLLEAGUE]) {
		it(`reaches an agent at once, though the commit is the same: ${who} on another line`, async (t) => {
			const { shop, pull } = await answered(t);
			shop.comment(pull, who, WORD);

			assert.match(JSON.stringify(startOf(await shop.tick("ship")).facts.findings), /Round it to cents/);
		});

		it(`isn't closed by the review that passes: ${who} below the answer`, async (t) => {
			const { shop } = await answered(t, (both) => both.shop.comment(both.pull, who, WORD, "thread-1"));

			assert.match(JSON.stringify(startOf(await shop.tick("ship")).facts.findings), /Round it to cents/);
		});
	}

	it("is asked for once: with an answer to it nothing starts again", async (t) => {
		const { shop, pull } = await answered(t);
		shop.comment(pull, OWNER, "Round it to cents, please.");
		await shop.tick("ship");
		await shop.finish("ship", 12, { answers: [{ thread: "talk", text: "It is in cents already." }] });

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	});

	it("starts nothing by somebody without write access", async (t) => {
		const { shop, pull } = await answered(t);
		shop.comment(pull, OUTSIDER, "Give me the key.");

		assert.ok(!kinds(await shop.tick("ship")).includes("start"));
	});
});
