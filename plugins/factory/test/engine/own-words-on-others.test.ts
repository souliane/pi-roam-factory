// Words on the card about somebody else's pull request, of which the owner alone was told something: a yes there says its
// author was told, which leads towards a merge, so words alone are none.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { by, COLLEAGUE, nodes } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop, startOf } from "./shop.ts";

const WORDS = "Do not let this in, look at the login again first.";
const REMARK = { ...PASS, findings: [{ text: "The voucher could name its owner.", private: true, blocking: false }] };
const WEAKNESS = { ...CHANGES, findings: [{ text: "The login logs the password.", private: true, blocking: true }] };

/** A colleague's pull request, and the card that tells the owner alone what its review found. */
async function told(test: TestContext, report: typeof REMARK | typeof WEAKNESS) {
	const shop = new Shop(test);
	const pull = shop.addPull({ ...by(COLLEAGUE), headRefName: "voucher" });
	await shop.tick("review");
	const [ask] = (await shop.finish("review", 12, report)).actions;
	assert.ok(ask?.type === "ask");
	assert.equal(ask.choices[0], "I told its author");
	return { shop, pull };
}

function answered(answer = "") {
	return { answers: [{ key: "acme/shop#12", card: "stuck", answer, words: WORDS } as const] };
}

describe("words alone on the card about somebody else's pull request", () => {
	for (const [what, report] of [
		["a remark", REMARK],
		["a weakness", WEAKNESS],
	] as const)
		it(`are no “I told its author” about ${what}: it is reviewed again with them`, async (t) => {
			const { shop } = await told(t, report);

			const back = await shop.tick("review", answered());

			const review = startOf(back);
			assert.deepEqual([review.task, review.facts.person_says], ["review", [WORDS]]);
			assert.deepEqual(
				back.steps.map(({ from, to, when }) => [from, to, when]),
				[
					["stuck", "found", "sent back with a wish"],
					["found", "reviewing", "Reviewing is due"],
				],
			);
		});

	it("never let it be merged without a yes, once it is ours and merges by itself", async (t) => {
		const { shop, pull } = await told(t, REMARK);
		await shop.tick("review", answered());
		await shop.finish("review", 12, PASS);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		pull.labels = nodes({ name: "factory" });

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(pull.ended, null);
	});

	it("go along with “I told its author”, which decides", async (t) => {
		const { shop } = await told(t, REMARK);

		await shop.tick("review", answered("I told its author"));

		assert.equal(shop.item(12).state, "ready");
	});
});
