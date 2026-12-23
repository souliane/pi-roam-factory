// A comment on a line by somebody without write access: it holds no merge up, and no merge goes over it unseen.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { COLLEAGUE, OUTSIDER, type PlayedPull } from "./played-github.ts";
import { PASS, Shop } from "./shop.ts";

const HOLD = "HOLD-IT-UP";

/** #12 with a review that passed, and "Merge by itself" on. */
async function passed(test: TestContext, comment: (shop: Shop, pull: PlayedPull) => void) {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	const pull = shop.addPull();
	comment(shop, pull);
	await shop.tick("review");
	await shop.finish("review", 12, PASS);
	return { shop, pull };
}

describe("an open comment by somebody without write access", () => {
	it("makes the merge a question that says whose it is, and a yes passes it over", async (t) => {
		const { shop, pull } = await passed(t, (its, on) => its.comment(on, OUTSIDER, HOLD));
		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask" && ask.card === "merge");
		const words = `Still open: a comment by somebody without write access, @${OUTSIDER}.`;
		assert.ok(ask.text.includes(`${words} No agent reads such comments, and a merge passes them over.`), ask.text);
		assert.doesNotMatch(ask.text, /HOLD-IT-UP/);
		assert.equal(shop.item(12).note, `Reviewed and ready: may it be merged? ${words}`);
		assert.equal(pull.ended, null);

		await shop.answer("ship", 12, "merge", "Merge");
		assert.equal(pull.ended, "merged");
	});

	it("takes no open card back when it comes later, and stands in the line then", async (t) => {
		const { shop, pull } = await passed(t, () => {});
		shop.settings = { ...shop.settings, merge: "ask" };
		await shop.tick("ship");
		for (const id of ["a", "b"]) shop.comment(pull, OUTSIDER, HOLD, id);
		for (const login of ["lou", "max", "pat"]) shop.comment(pull, login, HOLD, login);

		assert.deepEqual((await shop.tick("ship")).actions, []);
		assert.equal(
			shop.item(12).note,
			`Reviewed and ready: may it be merged? Still open: 5 comments by people without write access, @${OUTSIDER}, @lou, @max and 1 more.`,
		);
	});

	it("is named, too, when a rule of the repository waits for it", async (t) => {
		const { shop, pull } = await passed(t, (its, on) => its.comment(on, OUTSIDER, HOLD));
		pull.mergeStateStatus = "BLOCKED";
		await shop.tick("ship");

		assert.equal(
			shop.item(12).note,
			"The review passed. Not merged yet: a rule of the repository holds it back. " +
				`Still open: a comment by somebody without write access, @${OUTSIDER}.`,
		);
	});

	it("is nothing any more once it is resolved", async (t) => {
		const { pull, shop } = await passed(t, (its, on) => its.comment(on, OUTSIDER, HOLD));
		for (const thread of pull.reviewThreads.nodes) thread.isResolved = true;
		await shop.tick("ship");
		assert.equal(pull.ended, "merged");
	});

	it("becomes work, as before, when somebody with write access answers in it", async (t) => {
		const { shop, pull } = await passed(t, (its, on) => {
			its.comment(on, OUTSIDER, HOLD);
			its.comment(on, COLLEAGUE, "True, please repair it.");
		});
		const { actions } = await shop.tick("ship");
		assert.ok(actions[0]?.type === "start" && actions[0].task === "ship");
		assert.equal(pull.ended, null);
	});
});
