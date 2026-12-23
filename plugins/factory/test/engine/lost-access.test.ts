// Somebody loses write access while an agent works for them: it ends, nothing of it is posted, and a person is asked.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { Loop } from "../../engine/shapes.ts";
import { by, COLLEAGUE, nodes, type PlayedPull } from "./played-github.ts";
import { nameForASecondLook } from "./samples.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const BUILT = { kind: "pull request", title: "Add a gift card", text: "It lowers the total." };

/** What was said in the threads of #12. */
function saidOn({ reviewThreads }: PlayedPull): readonly string[] {
	return reviewThreads.nodes.flatMap(({ comments }) => comments.nodes.map(({ body }) => body));
}

function leave(shop: Shop): void {
	shop.permissions[COLLEAGUE] = "read";
}

/** The colleague's #12 with the label, and an agent that reviews it. */
async function reviewed(test: TestContext) {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	const pull = shop.addPull({ ...by(COLLEAGUE), headRefName: "kim", labels: nodes({ name: "factory" }) });
	assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	return { shop, pull };
}

/** The same with a finding, and an agent that repairs it. */
async function repaired(test: TestContext): Promise<{ readonly shop: Shop; readonly pull: PlayedPull }> {
	const { shop, pull } = await reviewed(test);
	await shop.finish("review", 12, CHANGES);
	shop.comment(pull, COLLEAGUE, "Zero is a price too.");
	assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	return { shop, pull };
}

describe("when its author loses write access", () => {
	for (const loop of ["review", "ship"] as const satisfies readonly Loop[])
		it(`the review ends at the next look, by ${loop} too, and a card asks first`, async (t) => {
			const { shop } = await reviewed(t);
			leave(shop);

			const { actions, steps } = await shop.tick(loop);
			assert.equal(actions[0]?.type, "stop");
			assert.equal(steps[0]?.only, "its author lost write access");
			if (loop === "ship") await shop.tick("review");
			assert.equal(shop.item(12).state, "asked");
			assert.deepEqual(shop.writes, []);
		});

	it("a review that ended meanwhile is not posted", async (t) => {
		const { shop, pull } = await reviewed(t);
		leave(shop);
		await shop.finish("review", 12, PASS);

		assert.equal(shop.item(12).state, "asked");
		assert.deepEqual(shop.writes, []);
		for (const loop of ["ship", "review"] as const) await shop.tick(loop);
		assert.equal(pull.ended, null);
	});

	it("a second look ends, too", async (t) => {
		const { shop } = await reviewed(t);
		nameForASecondLook(shop, "src/**");
		shop.files.set(12, [{ filename: "src/pay.py", status: "modified", patch: "@@ -1 +1 @@\n-1\n+2" }]);
		await shop.finish("review", 12, null, { ended: "failed" });
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("review");
		assert.equal(shop.item(12).state, "second-look");

		leave(shop);
		assert.deepEqual(kinds(await shop.tick("ship")), ["stop"]);
	});

	it("a repair ends, and neither its answers nor its new text are posted", async (t) => {
		const { shop, pull } = await repaired(t);
		const before = [shop.writes.length, saidOn(pull).length];
		leave(shop);
		const answers = [{ thread: pull.reviewThreads.nodes[0]?.id, text: "Repaired." }];
		await shop.finish("ship", 12, { answers, description: "It is another change now." });

		assert.deepEqual([shop.writes.length, saidOn(pull).length], before);
		assert.equal(shop.item(12).state, "found");
		assert.deepEqual(kinds(await shop.tick("review")), ["ask"]);
	});

	it("the same answers are posted while the author may still write", async (t) => {
		const { shop, pull } = await repaired(t);
		const answers = [{ thread: pull.reviewThreads.nodes[0]?.id, text: "Repaired." }];
		await shop.finish("ship", 12, { answers });

		assert.ok(saidOn(pull).some((said) => said.startsWith("Repaired.")));
	});

	it("what an agent built for their issue isn't opened", async (t) => {
		const shop = new Shop(t);
		shop.addIssue(by(COLLEAGUE));
		await shop.tick("code");
		leave(shop);
		shop.branches.add("factory/7-add-a-gift-card");
		const { actions } = await shop.finish("code", 7, BUILT);

		assert.deepEqual(actions.at(-1)?.type, "ask");
		assert.deepEqual([shop.item(7).state, shop.writes], ["asked", []]);
	});
});
