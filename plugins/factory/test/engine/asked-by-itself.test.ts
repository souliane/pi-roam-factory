// What already asks “Merge?” when nothing is left to ask a person about.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { CardAnswer, Loop } from "../../engine/shapes.ts";
import { OUTSIDER, type PlayedPull } from "./played-github.ts";
import { nameForASecondLook } from "./samples.ts";
import { kinds, PASS, Shop, startOf } from "./shop.ts";

type Change = (shop: Shop, pull: PlayedPull) => void;
type Reason = { readonly stand?: Change; readonly report?: object };

const WEIGHED = { weakened: [{ id: 1, reason: "The cart needs it." }] };

/** #12 asks “Merge?”, and from now on the factory merges by itself. */
async function asked(test: TestContext, { stand, report = {} }: Reason = {}) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	stand?.(shop, pull);
	await shop.tick("review");
	await shop.finish("review", 12, { ...PASS, ...report });
	await shop.tick("ship");
	assert.equal(shop.item(12).state, "asked-to-merge");
	shop.settings = { ...shop.settings, merge: "by-itself" };
	return { shop, pull };
}

function changes(filename: string, status: string, line: string): Change {
	return (shop) => shop.files.set(12, [{ filename, status, patch: `@@ -1 +1 @@\n${line}` }]);
}

function mergesOf(shop: Shop): readonly string[] {
	return shop.writes.map(({ path }) => String(path)).filter((path) => path.endsWith("/merge"));
}

/** What a card may have come for that still holds. */
const REASONS: Readonly<Record<string, Reason>> = {
	"it brings a new package": {
		stand: changes("package-lock.json", "modified", '+    "node_modules/left-pad": {'),
		report: WEIGHED,
	},
	"a test is gone": { stand: changes("test/cart.test.ts", "removed", '-it("a", () => {});'), report: WEIGHED },
	"it changes a marked file": {
		stand: (shop, pull) => {
			nameForASecondLook(shop, "ask VERSION\n");
			changes("VERSION", "modified", "+1.5.0")(shop, pull);
		},
	},
	"the review told something in private": {
		report: { findings: [{ text: "The log keeps addresses for a year.", blocking: false, private: true }] },
	},
	"no check has run on it": { stand: (shop, pull) => shop.setChecks(pull, null) },
	"somebody without write access has an open comment": {
		stand: (shop, pull) => shop.comment(pull, OUTSIDER, "Hold it."),
	},
};

/** How such a reason goes away without a new commit. */
const OVER: Readonly<Record<string, Change>> = {
	"no check has run on it": (shop, pull) => shop.setChecks(pull, "SUCCESS"),
	"somebody without write access has an open comment": (_shop, pull) => {
		for (const thread of pull.reviewThreads.nodes) thread.isResolved = true;
	},
};

describe("a pull request that asks “Merge?”, where the factory merges by itself by now", () => {
	it("is merged without an answer once Shipping is due, and its card is taken back", async (t) => {
		const { shop, pull } = await asked(t);

		const { actions, steps } = await shop.tick("ship");

		assert.deepEqual(actions, [{ type: "withdraw", key: "acme/shop#12", staysForWords: true }]);
		assert.deepEqual(
			steps.map(({ from, to, when }) => [from, to, when]),
			[
				["asked-to-merge", "merging", "Shipping is due"],
				["merging", "merged", "merged on GitHub"],
			],
		);
		assert.deepEqual([shop.item(12).state, pull.ended], ["merged", "merged"]);
	});

	for (const [why, card] of Object.entries(REASONS))
		it(`still asks where ${why}`, async (t) => {
			const { shop } = await asked(t, card);

			assert.deepEqual(kinds(await shop.tick("ship")), []);
			assert.deepEqual([shop.item(12).state, mergesOf(shop)], ["asked-to-merge", []]);
		});

	for (const [why, goAway] of Object.entries(OVER))
		it(`is merged once it is over that ${why}`, async (t) => {
			const { shop, pull } = await asked(t, REASONS[why]);
			goAway(shop, pull);

			assert.deepEqual(kinds(await shop.tick("ship")), ["withdraw"]);
			assert.equal(shop.item(12).state, "merged");
		});

	const answer = (given: Pick<CardAnswer, "answer" | "words">) => ({
		answers: [{ key: "acme/shop#12", card: "merge" as const, ...given }],
	});

	it("is declined by a “Not now” that reaches the same look", async (t) => {
		const { shop } = await asked(t);

		await shop.tick("ship", answer({ answer: "Not now" }));

		assert.deepEqual([shop.item(12).state, mergesOf(shop)], ["declined", []]);
	});

	it("is repaired where words reach the same look", async (t) => {
		const { shop } = await asked(t);

		const back = await shop.tick("ship", answer({ answer: "", words: "Round up." }));

		assert.deepEqual(startOf(back).facts.person_says, ["Round up."]);
		assert.deepEqual([shop.item(12).state, mergesOf(shop)], ["fixing", []]);
	});

	it("keeps its card for as long as something else holds it back", async (t) => {
		const { shop, pull } = await asked(t);
		const stays = async (loop: Loop, why: string) => {
			assert.deepEqual(kinds(await shop.tick(loop)), [], why);
			assert.deepEqual([shop.item(12).state, mergesOf(shop)], ["asked-to-merge", []], why);
		};

		shop.onHold = ["acme/shop#12"];
		await stays("ship", "on hold");
		shop.onHold = [];
		shop.loopIsOn = false;
		await stays("ship", "Shipping off");
		shop.loopIsOn = true;
		shop.settings = { ...shop.settings, merge: "ask" };
		await stays("ship", "Ask me again");
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await stays("review", "Reviewing");
		await stays("code", "Coding");
		Object.assign(pull, { mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" });
		await stays("ship", "GitHub works out whether it fits");

		Object.assign(pull, { mergeable: "MERGEABLE", mergeStateStatus: "CLEAN" });
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "merged");
	});

	it("goes in after the one before it, not in the same look", async (t) => {
		const shop = new Shop(t);
		const numbers = [12, 13];
		for (const number of numbers) {
			shop.addPull({ number, headRefName: `factory/${number}-gift` });
			await shop.tick("review");
			await shop.finish("review", number, PASS);
		}
		await shop.tick("ship");
		const states = () => numbers.map((number) => shop.item(number).state);
		assert.deepEqual(states(), ["asked-to-merge", "asked-to-merge"]);
		shop.settings = { ...shop.settings, merge: "by-itself" };

		await shop.tick("ship");
		assert.deepEqual([new Set(states()), mergesOf(shop).length], [new Set(["asked-to-merge", "merged"]), 1]);
		await shop.tick("ship");
		assert.deepEqual([states(), mergesOf(shop).length], [["merged", "merged"], 2]);
	});
});
