// Several pull requests of the factory's at once: what the merge of one does to the others.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { MOST_ROUNDS } from "../../engine/case-repairs.ts";
import type { PlayedPull } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const CONFLICT = { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" };
const BEHIND = { mergeable: "MERGEABLE", mergeStateStatus: "BEHIND" };
const FITS = { mergeable: "MERGEABLE", mergeStateStatus: "CLEAN" };

const commit = (digit: number | string) => String(digit).repeat(40);
/** A commit of main's, another for each `nth`. */
const onMain = (nth: number) => String(nth).padStart(40, "d");
const AFTER_ITS_ROUNDS = new RegExp(`^After ${MOST_ROUNDS} rounds of repairs`);

/** Somebody else's change gets into main, which #12 then no longer fits. */
function mergeAnother(shop: Shop, pull: PlayedPull, digit: number, what: Partial<PlayedPull> = CONFLICT): void {
	shop.setMain("SUCCESS", onMain(digit));
	Object.assign(pull, what);
}

/** #12 with a review of its first commit. */
async function reviewed(test: TestContext, report: Readonly<Record<string, unknown>> = PASS) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, report);
	return { shop, pull };
}

/** Its repair begins, and brings a commit after which it is as in `after`. */
async function repair(shop: Shop, pull: PlayedPull, digit: number, after: Partial<PlayedPull> = FITS): Promise<void> {
	assert.deepEqual(kinds(await shop.tick("ship")), ["start"], `repair ${digit} begins`);
	Object.assign(pull, after);
	shop.push(pull, commit(digit));
	await shop.finish("ship", 12);
}

async function review(shop: Shop, report: Readonly<Record<string, unknown>> = PASS): Promise<void> {
	assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	await shop.finish("review", 12, report);
}

describe("a pull request while others are merged", () => {
	for (const [name, what] of [
		["conflicts with", CONFLICT],
		["is behind", BEHIND],
	] as const)
		it(`is repaired each time it ${name} main, and never stuck for it`, async (t) => {
			const { shop, pull } = await reviewed(t);
			for (const digit of [3, 4, 5, 6]) {
				mergeAnother(shop, pull, digit, what);
				await repair(shop, pull, digit);
				await review(shop);
			}

			assert.equal(shop.item(12).state, "ready");
			assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
			assert.equal(shop.item(12).state, "asked-to-merge");
		});

	it("steps aside after ten such repairs, or a busy main would cost an agent for ever", async (t) => {
		const { shop, pull } = await reviewed(t);
		mergeAnother(shop, pull, 3);
		await repair(shop, pull, 3);
		assert.equal(shop.item(12).conflictRepairs, 1);
		await review(shop);
		shop.items = shop.items.map((item) => ({ ...item, conflictRepairs: 10 }));
		mergeAnother(shop, pull, 4);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(
			shop.item(12).whyAside,
			"It clashed again and again with what others merged or what goes before it, after 10 repairs of nothing else.",
		);
		assert.deepEqual([shop.item(12).state, shop.item(12).rounds], ["aside", 0]);
	});

	it("isn't stuck either where the next merge always comes during its review", async (t) => {
		const { shop, pull } = await reviewed(t);
		mergeAnother(shop, pull, 3);
		for (const digit of [3, 4, 5]) {
			await repair(shop, pull, digit);
			assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
			mergeAnother(shop, pull, digit + 1);
			await shop.finish("review", 12, PASS);
		}

		await repair(shop, pull, 6);
		assert.equal(shop.item(12).state, "found");
	});

	it("steps aside when repair after repair leaves the conflict though main stood still", async (t) => {
		const { shop, pull } = await reviewed(t);
		mergeAnother(shop, pull, 3);
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
		const came: string[] = [];
		for (let nth = 0; nth < MOST_ROUNDS; nth++) {
			shop.push(pull, commit(nth + 3));
			came.push(...kinds(await shop.finish("ship", 12)));
		}

		assert.deepEqual(came, new Array(MOST_ROUNDS - 1).fill("start"));
		assert.equal(
			shop.item(12).whyAside,
			`After ${MOST_ROUNDS} rounds of repairs it still isn't ready: it conflicts with main.`,
		);
	});

	it("still steps aside after its rounds of findings, with a merge of another in between", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		for (let digit = 3; digit < MOST_ROUNDS + 2; digit++) {
			await repair(shop, pull, digit);
			await review(shop, CHANGES);
		}
		for (const thread of pull.reviewThreads.nodes) thread.isResolved = true;
		pull.own.nodes = [];
		mergeAnother(shop, pull, MOST_ROUNDS + 2);
		await repair(shop, pull, MOST_ROUNDS + 2);
		await review(shop, CHANGES);
		await repair(shop, pull, MOST_ROUNDS + 3);
		await review(shop, CHANGES);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.match(shop.item(12).whyAside ?? "", AFTER_ITS_ROUNDS);
	});

	it("steps aside after its rounds in which it had findings, too, however often main moves", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		for (let digit = 3; digit < MOST_ROUNDS + 3; digit++) {
			mergeAnother(shop, pull, digit);
			await repair(shop, pull, digit);
			await review(shop, CHANGES);
		}
		mergeAnother(shop, pull, MOST_ROUNDS + 3);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.match(shop.item(12).whyAside ?? "", AFTER_ITS_ROUNDS);
	});

	it("is repaired for a new conflict though its last repair only answered and left the commit as it was", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		await shop.tick("ship");
		await shop.finish("ship", 12, { answers: [{ thread: "thread-1", text: "Not changed: no cart is empty." }] });
		await review(shop);
		assert.equal(shop.item(12).state, "ready");
		mergeAnother(shop, pull, 3);

		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("goes by the branch it goes to: one that stood still counts the round, whatever main does", async (t) => {
		const { shop, pull } = await reviewed(t);
		Object.assign(pull, { baseRefName: "release", baseRef: { target: { oid: commit(7) } } });
		mergeAnother(shop, pull, 3);
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
		for (let digit = 3; digit < MOST_ROUNDS + 3; digit++) {
			shop.setMain("SUCCESS", onMain(digit + 1));
			shop.push(pull, commit(digit));
			await shop.finish("ship", 12);
		}

		assert.equal(
			shop.item(12).whyAside,
			`After ${MOST_ROUNDS} rounds of repairs it still isn't ready: it conflicts with release.`,
		);
	});

	it("still steps aside when a check of its own fails after each of six passes", async (t) => {
		const { shop, pull } = await reviewed(t);
		for (const digit of [3, 4, 5, 6, 7, 8]) {
			shop.setChecks(pull, "FAILURE");
			await repair(shop, pull, digit);
			await review(shop);
		}
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.match(shop.item(12).whyAside ?? "", /^After 6 repairs in all it still isn't ready: its checks fail\.$/);
	});
});
