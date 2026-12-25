// A person's comment on a line that is met: a review that passed says so, and the factory resolves it. What waits, asks or sets
// a condition stays the person's.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { isAsItWasRead, mayBeMet } from "../../engine/comments-met.ts";
import type { Thread } from "../../engine/things.ts";
import { COLLEAGUE, OUTSIDER, OWNER } from "./played-github.ts";
import { CHANGES, PASS, Shop, startOf } from "./shop.ts";

const ANSWER = "Fixed: it is rounded now.\n\n<!-- factory:answer -->";
const PLACE = "test_total_is_rounded";
type Met = readonly { readonly thread: string; readonly place: string }[];
const met = (...threads: readonly string[]): Met => threads.map((thread) => ({ thread, place: PLACE }));

/** Our #12 under review, with a comment by `login` that says `text` and was answered. */
async function inReview(test: TestContext, text = "Round the total.", login = OWNER) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	shop.comment(pull, login, text);
	shop.comment(pull, OWNER, ANSWER);
	const { facts } = startOf(await shop.tick("review"));
	const thread = () => pull.reviewThreads.nodes.find(({ id }) => id === "talk")!;
	const isOffered = (facts.findings as { may_be_met?: true }[]).some((each) => each.may_be_met);
	return { shop, pull, thread, isOffered };
}

describe("a person's comment that is met", () => {
	it("is resolved by the review that passes, with what shows it, and no longer holds the merge", async (t) => {
		const { shop, thread, isOffered } = await inReview(t);
		assert.equal(isOffered, true);
		await shop.finish("review", 12, { ...PASS, met: met("talk") });
		assert.equal(thread().isResolved, true);
		assert.match(
			thread().comments.nodes.at(-1)!.body,
			/^Met on 1111111: test_total_is_rounded\n\n<!-- factory:answer -->$/,
		);
		const [card] = (await shop.tick("ship")).actions;
		assert.ok(card?.type === "ask" && card.card === "merge");
	});

	it("stays open where the review doesn't name it, or found something else", async (t) => {
		const passed = await inReview(t);
		await passed.shop.finish("review", 12, PASS);
		await passed.shop.tick("ship");
		assert.equal(passed.thread().isResolved, false);
		assert.match(passed.shop.item(12).note, /comments on it are still open/);

		const { shop, thread } = await inReview(t);
		await shop.finish("review", 12, { ...CHANGES, met: met("talk") });
		assert.equal(thread().isResolved, false);
	});

	it("stays open where somebody wrote on it while the review was at work, or it isn't there", async (t) => {
		const { shop, pull, thread } = await inReview(t);
		thread().comments.nodes.push({
			...pull.reviewThreads.nodes[0]!.comments.nodes[0]!,
			body: ANSWER,
			createdAt: "2027-01-01T00:00:00Z",
		});
		await shop.finish("review", 12, { ...PASS, met: met("talk", "gone") });
		assert.equal(thread().isResolved, false);
	});

	for (const [what, text] of [
		["waits", "Please wait with this one."],
		["holds the merge", "Don't merge before I am back."],
		["waits in German", "Bitte noch nicht."],
		["asks", "Round the total.\n\nWhy not in the cart?"],
	] as const)
		it(`stays open, whatever the review says, where it ${what}`, async (t) => {
			const { shop, thread, isOffered } = await inReview(t, text);
			assert.equal(isOffered, false);
			await shop.finish("review", 12, { ...PASS, met: met("talk") });
			assert.equal(thread().isResolved, false);
		});

	it("stays open where a stranger wrote in the same conversation, before the answer or after it", async (t) => {
		for (const order of [
			[OUTSIDER, OWNER],
			[OWNER, OUTSIDER],
		]) {
			const shop = new Shop(t);
			const pull = shop.addPull();
			shop.comment(pull, OWNER, "Round the total.");
			for (const login of order) shop.comment(pull, login, login === OWNER ? ANSWER : "It is wrong for me, too.");
			const { facts } = startOf(await shop.tick("review"));
			assert.doesNotMatch(JSON.stringify(facts.findings), /may_be_met/);
			await shop.finish("review", 12, { ...PASS, met: met("talk") });
			assert.equal(pull.reviewThreads.nodes[0]!.isResolved, false);
		}
	});

	it("stays its author's on somebody else's pull request, and a stranger's word is never offered", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull({ headRefName: "fix-login", author: { __typename: "User", login: COLLEAGUE } });
		shop.comment(pull, OWNER, "Round the total.");
		shop.comment(pull, OWNER, ANSWER);
		const { facts } = startOf(await shop.tick("review"));
		assert.doesNotMatch(JSON.stringify(facts.findings), /may_be_met/);
		await shop.finish("review", 12, { ...PASS, met: met("talk") });
		assert.equal(pull.reviewThreads.nodes[0]!.isResolved, false);

		assert.equal((await inReview(t, "Round the total.", OUTSIDER)).isOffered, false);
	});
});

describe("the words of a comment", () => {
	const thread = (...texts: readonly string[]): Thread => ({
		id: "talk",
		path: "a.py",
		line: 1,
		resolved: false,
		byFactory: false,
		comments: texts.map((text) => ({ author: OWNER, trusted: true, text, at: "2026-12-22T10:00:00Z" })),
	});

	it("hold it open only where they hold, ask, or have no answer yet", () => {
		for (const text of [
			"The sum is rounded twice until the cart is saved.",
			'The button says "Buy". Give it a test of its own, one that is red without this change.',
			"Before the voucher is taken off, the total is too high.",
			"The total is wrong once a voucher is used, only after the second one.",
			"A cart with three mugs shows no shipping, and the footer calls that free.",
			"Name the price that counts, and use the same one in the mail.",
			"The headings can go. The help page explains them below its table.",
			"Nothing covers the empty cart; a short test is enough.",
			"See https://shop.example/cart?id=7 for the case.",
		])
			assert.equal(mayBeMet(thread(text, ANSWER)), true, text);
		for (const text of ["Stop.", "Hold off for now.", "Not yet, please.", "Is that so? ", "Warte auf mich."])
			assert.equal(mayBeMet(thread(text, ANSWER)), false, text);
		for (const text of [
			"Merge only once #40 is in.",
			"Leave this open until I have looked.",
			"I want to see it on my phone first.",
			"Ask me before this goes out.",
			"Merge this after Monday.",
			"Don't ship this before the holidays.",
			"Please hold this.",
			"On hold.",
			"Please keep open.",
			"It must not go live yet.",
			"Sobald #40 da steht.",
			"Erst wenn ich es sehe.",
			"Use the new helper once #40 is in.",
			"Is this right? I doubt it.",
		])
			assert.equal(mayBeMet(thread(text, ANSWER)), false, text);
		assert.equal(mayBeMet(thread("Round it.")), false, "nobody has answered it");
		assert.equal(mayBeMet(thread("Round it.", ANSWER, "Still wrong.")), false);
		assert.equal(mayBeMet({ ...thread("Round it.", ANSWER), byFactory: true }), false);
		assert.equal(mayBeMet({ ...thread("Round it.", ANSWER), resolved: true }), false);
	});

	it("count as they were read when the review began", () => {
		assert.equal(isAsItWasRead(thread("Round it."), "2026-12-22T10:00:00Z"), true);
		assert.equal(isAsItWasRead(thread("Round it."), "2026-12-22T09:59:59Z"), false);
	});
});
