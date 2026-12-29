// How many repairs a pull request gets: in a row without a review that passed, and in all until a person has a say.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { MOST_ROUNDS } from "../../engine/case-repairs.ts";
import { OWNER, type PlayedPull } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const WORD = "Please round it to cents.";

function ours(test: TestContext): { shop: Shop; pull: PlayedPull } {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	return { shop, pull: shop.addPull() };
}

type Played = {
	/** What a review of the commit says. */
	readonly verdict: typeof PASS | typeof CHANGES;
	/** Each new commit's check is red again once it was reviewed. */
	readonly redAfterwards?: boolean;
};

/** An agent's commit, on which nothing has failed yet. */
function pushed(shop: Shop, pull: PlayedPull, nth: number): void {
	pull.headRefOid = String(nth).padStart(40, "c");
	shop.setChecks(pull, "SUCCESS");
}

/** Agents that commit each time and answer nothing, until nothing starts any more. How many repairs that took. */
async function untilNothingStarts(shop: Shop, pull: PlayedPull, { verdict, redAfterwards = false }: Played) {
	const state = () => shop.item(12).state;
	for (let repairs = 0; repairs < 20; repairs++) {
		await shop.tick("review");
		if (state() === "reviewing") await shop.finish("review", 12, verdict);
		if (redAfterwards) shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		if (state() !== "fixing") return repairs;
		pushed(shop, pull, repairs);
		await shop.finish("ship", 12, { answers: [] });
	}
	return 20;
}

describe("the repairs of a pull request", () => {
	it(`are ${MOST_ROUNDS} where no review passes`, async (t) => {
		const { shop, pull } = ours(t);

		assert.equal(await untilNothingStarts(shop, pull, { verdict: CHANGES }), MOST_ROUNDS);
		assert.match(shop.item(12).note, new RegExp(`^After ${MOST_ROUNDS} rounds of repairs it still isn't ready`));
	});

	it("end in the merge, never aside and with no card, where a review passes after four or after the last", async (t) => {
		for (const found of [4, MOST_ROUNDS]) {
			const { shop, pull } = ours(t);
			for (let repairs = 0; repairs < found; repairs++) {
				await shop.tick("review");
				await shop.finish("review", 12, CHANGES);
				assert.deepEqual(kinds(await shop.tick("ship")), ["start"], `repair ${repairs + 1} of ${found}`);
				pushed(shop, pull, repairs);
				await shop.finish("ship", 12, { answers: [] });
			}
			await shop.tick("review");
			await shop.finish("review", 12, PASS);

			assert.deepEqual(kinds(await shop.tick("ship")), []);
			assert.equal(pull.ended, "merged");
		}
	});

	it("leave one in all: it is tried again by itself once main has moved, and no card comes before", async (t) => {
		const { shop, pull } = ours(t);
		await untilNothingStarts(shop, pull, { verdict: CHANGES });
		assert.deepEqual((await shop.tick("ship")).actions, []);
		shop.setMain("SUCCESS", "e".repeat(40));

		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("begin anew with a review that passed, and are six in all", async (t) => {
		const { shop, pull } = ours(t);

		assert.equal(await untilNothingStarts(shop, pull, { verdict: PASS, redAfterwards: true }), 6);
		assert.deepEqual([shop.item(12).state, shop.item(12).rounds], ["aside", 0]);
		assert.match(shop.item(12).note, /^After 6 repairs in all it still isn't ready/);
	});

	it("bring a card at once after the sixth, and begin anew with its answer", async (t) => {
		const { shop, pull } = ours(t);
		await untilNothingStarts(shop, pull, { verdict: PASS, redAfterwards: true });
		assert.match(cardOf(await shop.tick("ship")).text, /is stuck: its repairs are used up\./);
		await shop.answer("ship", 12, "stuck", "Try again");

		assert.deepEqual([shop.item(12).state, shop.item(12).repairs], ["fixing", 1]);
	});

	it("begin anew when a person puts it first", async (t) => {
		const { shop, pull } = ours(t);
		await untilNothingStarts(shop, pull, { verdict: PASS, redAfterwards: true });
		shop.first = ["acme/shop#12"];
		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, shop.item(12).repairs], ["fixing", 1]);
	});

	it("don't begin anew with a pass that GitHub refused", async (t) => {
		const { shop, pull } = ours(t);
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");
		pushed(shop, pull, 1);
		await shop.finish("ship", 12, { answers: [] });
		await shop.tick("review");
		shop.refusals["pulls/12/reviews"] = { stderr: "gh: Validation Failed (HTTP 422)" };
		await shop.finish("review", 12, PASS);

		assert.deepEqual([shop.item(12).state, shop.item(12).rounds], ["aside", 1]);
	});
});

/** Each repair is answered in the thread, and another agent, signed in as the person, writes a new comment after it. */
async function answeredEachTime(shop: Shop, pull: PlayedPull) {
	shop.comment(pull, OWNER, WORD, "line-0");
	for (let repairs = 0; ; repairs++) {
		await shop.tick("ship");
		if (shop.item(12).state !== "fixing" || repairs === 20) return { repairs, last: `number ${repairs}.` };
		pushed(shop, pull, repairs);
		await shop.finish("ship", 12, { answers: [{ thread: `line-${repairs}`, text: "Rounded." }] });
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		shop.comment(pull, OWNER, `Not yet, number ${repairs + 1}.`, `line-${repairs + 1}`);
	}
}

function cardOf({ actions }: Awaited<ReturnType<Shop["tick"]>>) {
	const card = actions.find(({ type }) => type === "ask");
	assert.ok(card?.type === "ask", JSON.stringify(actions));
	return card;
}

describe("a person's word on a line", () => {
	it("gets no agent without end: then a card with it", async (t) => {
		const { shop, pull } = ours(t);
		shop.comment(pull, OWNER, WORD);

		assert.equal(await untilNothingStarts(shop, pull, { verdict: PASS }), 6);
		const card = cardOf(await shop.tick("ship"));
		assert.ok(card.text.includes(`@${OWNER}: ${WORD}`), card.text);
		assert.deepEqual(card.choices, ["Try again", "Leave it"]);
		assert.deepEqual((await shop.tick("ship")).actions, []);
	});

	it("is shown on a card after six repairs, though another agent writes a new one after each", async (t) => {
		const { shop, pull } = ours(t);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		const { repairs, last } = await answeredEachTime(shop, pull);
		assert.deepEqual([repairs, shop.item(12).state], [6, "aside"]);
		const card = cardOf(await shop.tick("ship"));
		assert.ok(card.text.includes(last), card.text);

		shop.comment(pull, OWNER, "And once more.", "line-99");
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "stuck", "a word counts nothing anew");
		await shop.answer("ship", 12, "stuck", "Try again");
		assert.deepEqual([shop.item(12).state, shop.item(12).repairs], ["fixing", 1]);
	});

	it("can't keep sessions going that bring nothing", async (t) => {
		const { shop, pull } = ours(t);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		shop.comment(pull, OWNER, WORD);
		let sessions = 0;
		for (let look = 0; look < 40; look++) {
			const wasAtWork = shop.item(12).state === "fixing";
			if (wasAtWork) shop.comment(pull, OWNER, `Not quite, number ${look}.`);
			const { actions } = wasAtWork ? await shop.finish("ship", 12, { answers: [] }) : await shop.tick("ship");
			sessions += actions.filter(({ type }) => type === "start").length;
		}

		assert.deepEqual([sessions, shop.item(12).state], [6, "stuck"]);
	});

	it("gets its answer also where the same few words stand there already", async (t) => {
		const { shop, pull } = ours(t);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		for (const word of [WORD, "And in the mail, too."]) {
			shop.comment(pull, OWNER, word);
			await shop.tick("ship");
			await shop.finish("ship", 12, { answers: [{ thread: "talk", text: "Done." }] });
			await shop.tick("review");
			await shop.finish("review", 12, PASS);
		}
		const said = pull.reviewThreads.nodes[0]?.comments.nodes.map(({ body }) => body.split("\n")[0]);

		assert.deepEqual(said, [WORD, "Done.", "And in the mail, too.", "Done."]);
		assert.equal(shop.item(12).repairs, 2);
	});

	it("counts the rounds anew, not the repairs, and brings back what lay aside or on a card about that", async (t) => {
		for (const isOnACard of [false, true]) {
			const { shop, pull } = ours(t);
			if (isOnACard) shop.comment(pull, OWNER, WORD);
			await untilNothingStarts(shop, pull, { verdict: CHANGES });
			await shop.tick("ship");
			assert.equal(shop.item(12).state, isOnACard ? "stuck" : "aside");
			shop.comment(pull, OWNER, "And in the mail, too.");
			await shop.tick("ship");

			const { state, rounds, repairs } = shop.item(12);
			assert.deepEqual([state, rounds, repairs], ["fixing", 0, MOST_ROUNDS + 1]);
		}
	});

	it("starts nothing in a thread that is closed", async (t) => {
		const { shop, pull } = ours(t);
		await untilNothingStarts(shop, pull, { verdict: CHANGES });
		shop.setChecks(pull, "PENDING");
		shop.comment(pull, OWNER, "Right, and it gets a change of its own.");
		for (const thread of pull.reviewThreads.nodes) thread.isResolved = true;

		assert.deepEqual((await shop.tick("ship")).actions, []);
		assert.equal(shop.item(12).state, "aside");
	});

	it("doesn't wake what a person stopped", async (t) => {
		const { shop, pull } = ours(t);
		shop.comment(pull, OWNER, WORD);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		await shop.finish("ship", 12, null, { ended: "stopped" });
		assert.equal(shop.item(12).state, "stuck");
		shop.comment(pull, OWNER, "And in the mail, too.");

		assert.deepEqual((await shop.tick("ship")).actions, []);
		assert.equal(shop.item(12).state, "stuck");
	});

	it("starts none where a person holds the work", async (t) => {
		const { shop, pull } = ours(t);
		await untilNothingStarts(shop, pull, { verdict: CHANGES });
		shop.onHold = ["acme/shop#12"];
		shop.comment(pull, OWNER, WORD);
		await shop.tick("ship");

		assert.equal(shop.item(12).state, "aside");
	});
});

describe("what stepped aside for want of a repair", () => {
	/** Aside with one finding of the last review still open. */
	async function lackingARepair(test: TestContext) {
		const { shop, pull } = ours(test);
		await untilNothingStarts(shop, pull, { verdict: CHANGES });
		assert.deepEqual([shop.item(12).state, shop.item(12).lacksRepair], ["aside", true]);
		assert.match(shop.item(12).note, /It goes on at once when nothing is left to repair and its checks are green\.$/);
		return { shop, pull };
	}
	const closeAll = (pull: PlayedPull) => {
		for (const thread of pull.reviewThreads.nodes) thread.isResolved = true;
	};

	it("is reviewed at once when a person closed what was left, and merged only after that", async (t) => {
		const { shop, pull } = await lackingARepair(t);
		assert.deepEqual((await shop.tick("ship")).actions, [], "it is still open");
		closeAll(pull);
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, pull.ended], ["found", null]);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");

		assert.equal(pull.ended, "merged");
	});

	it("waits until its checks are green", async (t) => {
		const { shop, pull } = await lackingARepair(t);
		closeAll(pull);
		for (const state of ["PENDING", "FAILURE"]) {
			shop.setChecks(pull, state);
			await shop.tick("ship");
			assert.equal(shop.item(12).state, "aside", state);
		}
	});

	it("goes on only once at the same commit", async (t) => {
		const { shop, pull } = await lackingARepair(t);
		const lying = shop.item(12);
		closeAll(pull);
		await shop.tick("ship");
		const { state, resumedAt } = shop.item(12);
		assert.deepEqual([state, resumedAt], ["found", lying.head]);
		shop.items = shop.items.map((item) => (item.key === lying.key ? { ...lying, resumedAt } : item));
		await shop.tick("ship");

		assert.equal(shop.item(12).state, "aside");
	});

	it("gets one repair more when that review finds something", async (t) => {
		const { shop, pull } = await lackingARepair(t);
		closeAll(pull);
		await shop.tick("review");

		assert.equal(await untilNothingStarts(shop, pull, { verdict: CHANGES }), 1);
	});

	it("isn't what a person holds, what GitHub refused, or a session that died", async (t) => {
		const { shop, pull } = await lackingARepair(t);
		closeAll(pull);
		shop.onHold = ["acme/shop#12"];
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "aside", "held");

		const refused = ours(t);
		await refused.shop.tick("review");
		refused.shop.refusals["pulls/12/reviews"] = { stderr: "gh: Validation Failed (HTTP 422)" };
		await refused.shop.finish("review", 12, PASS);
		refused.shop.refusals = {};
		await refused.shop.tick("ship");
		assert.deepEqual([refused.shop.item(12).state, refused.shop.item(12).lacksRepair], ["aside", false]);

		const died = ours(t);
		await died.shop.tick("review");
		await died.shop.finish("review", 12);
		await died.shop.finish("review", 12);
		await died.shop.tick("ship");
		assert.deepEqual([died.shop.item(12).state, died.shop.item(12).lacksRepair], ["aside", false]);
	});
});
