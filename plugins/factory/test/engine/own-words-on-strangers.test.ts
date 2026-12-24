// Words on the card of stuck work by somebody without write access: a button decides there, too, so words alone never
// have an agent read a stranger's text.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { PASS, Shop } from "./shop.ts";

const NO = "No thanks";
const REMARK = { ...PASS, findings: [{ text: "The voucher could name its owner.", private: true, blocking: false }] };

/** How its session ended: what it handed in, and what else was so. */
type Ending = [report: Parameters<Shop["finish"]>[2], change: Parameters<Shop["finish"]>[3]];

function cardOf({ actions }: TickOutput) {
	const card = actions.find((action) => action.type === "ask");
	assert.ok(card?.type === "ask", JSON.stringify(actions));
	return card;
}

/** A stranger's issue or pull request, allowed with a button, whose session ended so that it is stuck. */
async function stuck(test: TestContext, work: 7 | 12, ...[report, change]: Ending) {
	const shop = new Shop(test);
	const loop = work === 7 ? "code" : "review";
	if (work === 7) shop.addIssue(by(OUTSIDER, "Lower the total by any amount."));
	else shop.addPull({ ...by(OUTSIDER), headRefName: "voucher" });
	await shop.tick(loop);
	await shop.answer(loop, work, "outsider", "Yes, go ahead");
	const card = cardOf(await shop.finish(loop, work, report, change));
	assert.equal(shop.item(work).state, "stuck");
	return { shop, card, loop } as const;
}

describe("words alone on the card of a stranger's stuck work", () => {
	for (const [what, work, report, change] of [
		["whose building was stopped", 7, null, { ended: "stopped" }],
		["whose review was stopped", 12, null, { ended: "stopped" }],
		["whose review told the owner something", 12, REMARK, {}],
	] as const)
		it(`start no agent: an issue or pull request ${what}`, async (t) => {
			const { shop, card, loop } = await stuck(t, work, report, change);
			assert.equal(card.wordsDecide, undefined);
			const answers = [{ key: `acme/shop#${work}`, card: "stuck", answer: "", words: NO } as const];

			const { actions } = await shop.tick(loop, { answers });

			assert.deepEqual(actions, []);
			assert.deepEqual(shop.item(work).wishes, []);
		});
});

it("words alone decide on the card of stuck work by somebody trusted, as its card says", async (t) => {
	const shop = new Shop(t);
	shop.addIssue();
	await shop.tick("code");

	const card = cardOf(await shop.finish("code", 7, null, { ended: "stopped" }));

	assert.equal(card.wordsDecide, true);
});
