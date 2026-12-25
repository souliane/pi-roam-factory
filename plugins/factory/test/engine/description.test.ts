// The factory keeps the text of the pull requests it opened right: a repair hands in a new one.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { nodes, type PlayedPull } from "./played-github.ts";
import { CHANGES, PASS, Shop, startOf } from "./shop.ts";

/** Put together here, so that nobody takes this file for a leak. */
const TOKEN = `ghp_${"a1B2".repeat(9)}`;
const NEW = "Adds a gift card that lowers the total, never below zero.";

/** #12 while a session repairs it; what the pull request's text became once that handed in `description`. */
async function repaired(
	test: TestContext,
	description: string | null | undefined,
	change: Partial<PlayedPull> = {},
	meanwhile: (pull: PlayedPull, shop: Shop) => void = () => {},
) {
	const shop = new Shop(test);
	const closes = nodes({ number: 7, repository: { nameWithOwner: "acme/shop" } });
	const pull = shop.addPull({ body: "Adds a gift card.\n\nCloses #7", closingIssuesReferences: closes, ...change });
	await shop.tick("review");
	const words = { text: "The description doesn't name the limit.", blocking: false, for_person: true };
	await shop.finish("review", 12, { ...CHANGES, findings: [...CHANGES.findings, words] });
	const [start] = (await shop.tick("ship")).actions;
	assert.ok(start?.type === "start");
	meanwhile(pull, shop);
	const before = shop.items;
	const report = { answers: [], ...(description === undefined ? {} : { description }) };
	await shop.finish("ship", 12, report);
	const edits = () => shop.calls.filter(({ args }) => args.includes("PATCH")).length;
	return { shop, pull, facts: start.facts, before, report, edits };
}

describe("the text of a pull request that the factory opened", () => {
	it("becomes what its repair handed in, once, and still closes the issue", async (t) => {
		const { shop, pull, facts, before, report, edits } = await repaired(t, NEW);
		assert.equal(pull.body, `${NEW}\n\nCloses #7`);
		assert.deepEqual([facts.body_is_ours, facts.for_person], [true, "The description doesn't name the limit."]);

		shop.items = before;
		await shop.finish("ship", 12, report);
		assert.equal(edits(), 1);
	});

	for (const [what, description] of [
		["the repair says that it holds", null],
		["the report is an earlier version's", undefined],
		["the new one says the same", "Adds a gift card.\r\n\r\nCloses #7\r\n"],
	] as const)
		it(`stays when ${what}`, async (t) => {
			const { edits } = await repaired(t, description);
			assert.equal(edits(), 0);
		});

	it("stays when a person changed it while the session worked", async (t) => {
		const { pull, edits } = await repaired(t, NEW, {}, (shown) => {
			Object.assign(shown, { body: "By hand.", lastEditedAt: "2026-12-22T23:00:00Z" });
		});
		assert.deepEqual([edits(), pull.body], [0, "By hand."]);
	});

	it("stays on one that a person opened and handed over", async (t) => {
		const handedOver = { headRefName: "voucher", labels: nodes({ name: "factory" }) };
		const { facts, edits } = await repaired(t, NEW, handedOver);
		assert.deepEqual([edits(), facts.body_is_ours], [0, false]);
	});

	it("isn't changed to one that holds what is private, and a person is asked", async (t) => {
		const { shop, edits } = await repaired(t, `It takes ${TOKEN}.`);
		assert.equal(edits(), 0);
		assert.equal(shop.item(12).state, "stuck");
		assert.match(
			shop.item(12).note,
			/The new text of its pull request isn't posted: it holds something that looks like a secret/,
		);
	});

	it("that GitHub never takes is said on this pull request, and Shipping goes on with the others", async (t) => {
		const { shop, pull, edits } = await repaired(t, NEW, {}, (_pull, played) => {
			played.refusals = { PATCH: { stderr: "gh: Validation Failed (HTTP 422)" } };
			const other = played.addPull({ number: 13, headRefName: "factory/8-a-voucher" });
			played.setChecks(other, "FAILURE");
		});
		assert.deepEqual([edits(), pull.body], [1, "Adds a gift card.\n\nCloses #7"]);
		assert.equal(shop.item(12).state, "aside");
		assert.match(shop.item(12).note, /isn't posted\. GitHub said: gh: Validation Failed/);
		assert.equal(shop.item(13).state, "fixing");
	});
});

it("an answer is posted later when GitHub is out for a while", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	await shop.tick("ship");
	shop.refusals = { addPullRequestReviewThreadReply: { stderr: "gh: Bad Gateway (HTTP 502)" } };
	const answers = [{ thread: "thread-1", text: "Not changed: it can't be empty." }];
	const before = shop.items;
	await assert.rejects(shop.finish("ship", 12, { answers }), /Bad Gateway/);
	assert.equal(shop.items, before);
	const tried = () =>
		shop.calls.filter(({ args }) => args.join(" ").includes("addPullRequestReviewThreadReply")).length;
	assert.equal(tried(), 1);
	shop.refusals = {};
	// What a session handed in is given to the engine again until a look went through.
	await shop.finish("ship", 12, { answers });
	assert.equal(tried(), 2);
	assert.doesNotMatch(shop.item(12).note, /isn't posted/);
});

it("an answer that GitHub never takes is said on its pull request, and stops no other", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	await shop.tick("ship");
	shop.setChecks(shop.addPull({ number: 13, headRefName: "factory/8-a-voucher" }), "FAILURE");
	shop.refusals = { addPullRequestReviewThreadReply: { stderr: "gh: The conversation is locked (HTTP 403)" } };
	await shop.finish("ship", 12, { answers: [{ thread: "thread-1", text: "Not changed: it can't be empty." }] });
	assert.match(
		shop.item(12).note,
		/An answer of its session isn't posted\. GitHub said: gh: The conversation is locked/,
	);
	assert.equal(shop.item(13).state, "fixing");
});

/** #12 once its review handed in `report`, with GitHub's text as `body`. */
async function reviewedWith(
	test: TestContext,
	report: object,
	change: Partial<PlayedPull> = {},
	meanwhile: (shop: Shop, pull: PlayedPull) => void = () => {},
) {
	const shop = new Shop(test);
	const pull = shop.addPull({ body: "Adds a gift card for books.", ...change });
	const [start] = (await shop.tick("review")).actions;
	assert.ok(start?.type === "start");
	meanwhile(shop, pull);
	await shop.finish("review", 12, report as Record<string, unknown>);
	const edits = shop.calls.filter(({ args }) => args.includes("PATCH")).length;
	return { shop, pull, facts: start.facts, edits };
}

describe("a review that finds the text of the factory's pull request wrong", () => {
	it("puts it right with its pass, and the merge is asked for as ever", async (t) => {
		const { shop, pull, facts, edits } = await reviewedWith(t, { ...PASS, description: NEW });
		assert.deepEqual([facts.body_is_ours, pull.body, edits, shop.item(12).state], [true, NEW, 1, "ready"]);
		assert.deepEqual(
			(await shop.tick("ship")).actions.map(({ type }) => type),
			["ask"],
		);
	});

	for (const [what, report, change] of [
		["wants changes: the repair says how it stands", { ...CHANGES, description: NEW }, {}],
		["passes it without what a pass needs", { ...PASS, asked: [], description: NEW }, {}],
		["reviews one that a person opened", { ...PASS, description: NEW }, { headRefName: "voucher" }],
	] as const)
		it(`leaves it when it ${what}`, async (t) => {
			const { edits } = await reviewedWith(t, report, change);
			assert.equal(edits, 0);
		});

	it("leaves it when somebody pushed meanwhile: its commit is no longer the newest", async (t) => {
		const { shop, edits } = await reviewedWith(t, { ...PASS, description: NEW }, {}, (played, pull) =>
			played.push(pull),
		);
		assert.equal(edits, 0);
		assert.notEqual(shop.item(12).state, "ready");
	});

	const secret = { text: "Its number opens another customer's basket.", blocking: false, private: true };
	for (const [what, report, why] of [
		["holds a secret", { description: `It takes ${TOKEN}.` }, ": it holds something that looks like a secret."],
		[
			"comes with something private, in whatever words",
			{ description: "Any customer can read another's basket by its number.", findings: [secret] },
			", since it also found something that isn't for the public.",
		],
	] as const)
		it(`passes all the same when the new text ${what}: that isn't posted, and the merge card says so`, async (t) => {
			const { shop, edits } = await reviewedWith(t, { ...PASS, ...report });
			assert.deepEqual([edits, shop.item(12).state], [0, "ready"]);
			const [ask] = (await shop.tick("ship")).actions;
			assert.ok(ask?.type === "ask");
			assert.ok(
				ask.text.includes(
					`The text of the pull request is wrong. What its review wrote instead isn't posted${why}`,
				),
				ask.text,
			);
		});
});

for (const isOnALine of [false, true])
	it(`a text that alone is wrong is reviewed again once it was put right, at the same commit (${isOnALine ? "on a line" : "in the review"})`, async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull({
			headRefName: "factory/12-x",
			body: "Adds it.\n\n## How others do it\n\nNot looked.",
		});
		const finding = {
			text: "It had to look how others sign.",
			blocking: true,
			...(isOnALine && { file: "src/a.py", line: 1 }),
		};
		await shop.tick("review");
		await shop.finish("review", 12, { ...CHANGES, findings: [finding] });
		const { facts } = startOf(await shop.tick("ship"));
		assert.equal(facts.body_is_ours, true);
		const { headRefOid } = pull;
		const text = "Adds it.\n\n## How others do it\n\nSaleor signs with a key for each shop; taken.";
		const thread = isOnALine ? (pull.reviewThreads.nodes[0]?.id ?? null) : null;
		await shop.finish("ship", 12, { answers: [{ thread, text: "It says so now." }], description: text });
		assert.equal(shop.item(12).state, "found");
		const again = startOf(await shop.tick("review"));

		assert.deepEqual([again.task, again.head, pull.headRefOid], ["review", headRefOid, headRefOid]);
		await shop.finish("review", 12, PASS);
		assert.equal(shop.item(12).state, "ready");
	});
