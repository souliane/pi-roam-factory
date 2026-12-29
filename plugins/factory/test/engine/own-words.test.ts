// What a person writes on a card in their own words: what it does, whom it reaches, and where it must never stand.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { MOST_ROUNDS } from "../../engine/case-repairs.ts";
import { saysSomething } from "../../engine/own-words.ts";
import type { Card, TickOutput } from "../../engine/shapes.ts";
import { OurShop } from "./our-shop.ts";
import { openOrigin } from "./played-git.ts";
import { by, HEAD_2, nodes, OUTSIDER, OWNER } from "./played-github.ts";
import { CHANGES, kinds, PASS, placeOf, Shop, startOf } from "./shop.ts";

const WORDS = "Keep the total at zero when the voucher is worth more than the whole cart.";
const SENT_BACK = "sent back with a wish";

/** Our pull request #12, reviewed, with the card that asks to merge it. */
async function asked(test: TestContext) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, PASS);
	assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
	return { shop, pull };
}

/** `words` alone, or with the button `choice`, on the card about `work`. */
function say(shop: Shop, work: number | string, card: Card, words: string, choice = ""): Promise<TickOutput> {
	const loop = card === "merge" ? "ship" : "code";
	return shop.tick(loop, { answers: [{ key: `acme/shop#${work}`, card, answer: choice, words }] });
}

function mergesOf(shop: Shop): number {
	return shop.writes.filter(({ path }) => String(path).endsWith("/merge")).length;
}

describe("what says something", () => {
	const choices = ["Merge", "Not now"];
	for (const words of ["", "  \n ", "yes", "Yes!", " OK. ", "okay", "no", "No…", "merge", "“Merge”", "not now", "👍"])
		it(`is not “${words}”`, () => assert.equal(saysSomething(words, choices), false));
	for (const words of ["no tests", "yes, but rename it", "Merge it after the rename", "Rename it", "7"])
		it(`is “${words}”`, () => assert.equal(saysSomething(words, choices), true));
});

describe("words on the card that asks to merge", () => {
	it("send it back, to be repaired and reviewed again, until the card comes back and “Merge” merges it", async (t) => {
		const { shop, pull } = await asked(t);

		const back = await say(shop, 12, "merge", WORDS);

		const repair = startOf(back);
		assert.equal(repair.task, "ship");
		assert.deepEqual(repair.facts.person_says, [WORDS]);
		assert.deepEqual(repair.facts.problems, ["A person sent it back with what is to be changed."]);
		assert.deepEqual(back.steps[0], {
			key: "acme/shop#12",
			from: "asked-to-merge",
			to: "findings",
			when: SENT_BACK,
			only: "it is ours to change",
			by: "person",
			note: "Sent back with a wish. Waits for Shipping.",
			words: WORDS,
		});
		assert.deepEqual(kinds(back), ["start"]);
		assert.equal(mergesOf(shop), 0);

		shop.push(pull);
		await shop.finish("ship", 12);
		assert.deepEqual([shop.item(12).state, shop.item(12).rounds], ["found", 0], "no round was used up");
		const review = startOf(await shop.tick("review"));
		assert.deepEqual(review.facts.person_says, [WORDS]);
		await shop.finish("review", 12, PASS);

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		await shop.answer("ship", 12, "merge", "Merge");
		assert.equal(shop.item(12).state, "merged");
	});

	it("never merge it, whatever they say", async (t) => {
		for (const words of ["Merge it, please, it is fine.", "Yes, merge"]) {
			const { shop } = await asked(t);
			await say(shop, 12, "merge", words);
			assert.equal(shop.item(12).state, "fixing", words);
			assert.equal(mergesOf(shop), 0);
		}
	});

	it("mean the same with “Not now”, which without them leaves it", async (t) => {
		const { shop } = await asked(t);
		await say(shop, 12, "merge", WORDS, "Not now");
		assert.deepEqual([shop.item(12).state, shop.item(12).wishes], ["fixing", [WORDS]]);

		const other = await asked(t);
		await other.shop.answer("ship", 12, "merge", "Not now");
		assert.equal(other.shop.item(12).state, "declined");
	});

	it("go along with “Merge”, which decides", async (t) => {
		const { shop } = await asked(t);

		const { steps } = await say(shop, 12, "merge", WORDS, "Merge");

		assert.equal(shop.item(12).state, "merged");
		assert.equal(steps[0]?.words, WORDS);
		assert.deepEqual(shop.item(12).wishes, []);
	});

	it("still count for the newer head when a commit came while they were written", async (t) => {
		const { shop, pull } = await asked(t);
		shop.push(pull);

		const back = await say(shop, 12, "merge", WORDS);

		assert.deepEqual(kinds(back), ["withdraw", "start"]);
		assert.deepEqual(back.actions[0], { type: "withdraw", key: "acme/shop#12", staysForWords: true });
		assert.equal(startOf(back).head, HEAD_2);
		assert.deepEqual(startOf(back).facts.person_says, [WORDS]);
		assert.deepEqual(
			back.steps.map(({ when }) => when),
			["seen open", SENT_BACK, "Shipping is due"],
		);
		assert.equal(mergesOf(shop), 0);
	});

	for (const [what, isLate] of [
		["in the same look", false],
		["before they were heard", true],
	] as const)
		it(`stay in the history, sent with “Merge” when a commit came ${what}`, async (t) => {
			const { shop, pull } = await asked(t);
			shop.push(pull);
			if (isLate) await shop.tick("ship");
			const answers = [{ key: "acme/shop#12", card: "merge", answer: "Merge", words: WORDS, isLate } as const];

			const { steps } = await shop.tick("ship", { answers });

			assert.deepEqual(
				steps.filter(({ words }) => words === WORDS).map(({ from, to }) => [from, to]),
				[["found", "found"]],
			);
			assert.deepEqual(shop.item(12).wishes, []);
			assert.equal(mergesOf(shop), 0);
		});

	it("still count when its card was taken back before they were heard", async (t) => {
		const { shop, pull } = await asked(t);
		shop.push(pull);
		await shop.tick("ship");
		const answers = [{ key: "acme/shop#12", card: "merge", answer: "Not now", words: WORDS, isLate: true } as const];

		const back = await shop.tick("ship", { answers });

		assert.deepEqual([shop.item(12).state, shop.item(12).wishes], ["fixing", [WORDS]]);
		assert.equal(startOf(back).head, HEAD_2);
	});

	it("are kept for the next repair when an agent is at work on it already", async (t) => {
		const { shop, pull } = await asked(t);
		shop.push(pull);
		await shop.tick("review");
		const answers = [{ key: "acme/shop#12", card: "merge", answer: "", words: WORDS, isLate: true } as const];

		const { steps } = await shop.tick("ship", { answers });

		assert.deepEqual([shop.item(12).state, shop.item(12).sentBack], ["reviewing", "waiting"]);
		assert.deepEqual([steps[0]?.from, steps[0]?.to, steps[0]?.when], ["reviewing", "reviewing", SENT_BACK]);
		await shop.finish("review", 12, PASS);
		assert.deepEqual(startOf(await shop.tick("ship")).facts.person_says, [WORDS], "a pass doesn't skip them");
	});

	it("have nothing to wait for on its card once it is closed", async (t) => {
		const { shop, pull } = await asked(t);
		pull.ended = "closed";

		const { actions } = await shop.tick("ship");

		assert.deepEqual(actions, [{ type: "withdraw", key: "acme/shop#12" }]);
	});

	for (const [when, movedFirst] of [
		["as it stops asking", false],
		["later", true],
	] as const)
		it(`have no card to wait on once the pull request isn't the factory's, ${when}`, async (t) => {
			const { shop, pull } = await asked(t);
			const issue = shop.addIssue();
			await shop.tick("code");
			if (movedFirst) {
				shop.push(pull);
				await shop.tick("ship");
			}
			issue.labels = [];
			await shop.tick("code");

			const { actions } = await shop.tick("ship");

			assert.deepEqual(actions.at(-1), { type: "withdraw", key: "acme/shop#12" });
			assert.deepEqual((await shop.tick("ship")).actions, [], "it is taken back once");
		});

	it("never let it be merged without a yes, even where it merges by itself", async (t) => {
		const { shop, pull } = await asked(t);
		await say(shop, 12, "merge", WORDS);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.push(pull);
		await shop.finish("ship", 12);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(mergesOf(shop), 0);
	});

	it("are repaired also after all its rounds, and their repair counts as none", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		for (let round = 1; round <= MOST_ROUNDS; round++) {
			await shop.tick("ship");
			shop.push(pull, String(round + 2).repeat(40));
			await shop.finish("ship", 12);
			await shop.tick("review");
			await shop.finish("review", 12, round === MOST_ROUNDS ? PASS : CHANGES);
		}
		assert.equal(shop.item(12).rounds, MOST_ROUNDS);
		await shop.tick("ship");

		assert.deepEqual(kinds(await say(shop, 12, "merge", WORDS)), ["start"]);

		shop.push(pull, String(MOST_ROUNDS + 3).repeat(40));
		await shop.finish("ship", 12);
		assert.equal(shop.item(12).rounds, 0);
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"], "the factory goes on after its review");
	});

	it("may be answered with a reason instead of a commit, which a review judges", async (t) => {
		const { shop, pull } = await asked(t);
		await say(shop, 12, "merge", WORDS);

		await shop.finish("ship", 12, { answers: [{ thread: null, text: "Nothing to change: it can't go below." }] });

		assert.deepEqual([shop.item(12).state, shop.item(12).sentBack], ["found", "unchanged"]);
		assert.equal(pull.comments.nodes.length, 1);
		assert.deepEqual(startOf(await shop.tick("review")).facts.person_says, [WORDS]);
	});

	it("say why on the card that comes back, when the repair changed nothing", async (t) => {
		const { shop, pull } = await asked(t);
		await say(shop, 12, "merge", WORDS);
		await shop.finish("ship", 12, { answers: [{ thread: null, text: "The total can't go below zero." }] });
		await shop.tick("review");
		await shop.finish("review", 12, PASS);

		const [card] = (await shop.tick("ship")).actions;

		assert.ok(card?.type === "ask");
		assert.match(card.text, /\n\nNothing was changed for what you wrote: The total can't go below zero\.$/);
		shop.push(pull);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		const [next] = (await shop.tick("ship")).actions;
		assert.ok(next?.type === "ask");
		assert.doesNotMatch(next.text, /Nothing was changed/, "a later commit changed something");
	});

	it("are tried again when the repair brought nothing, and kept when it steps aside", async (t) => {
		const { shop } = await asked(t);
		await say(shop, 12, "merge", WORDS);

		const again = startOf(await shop.finish("ship", 12, { answers: [] }));
		assert.deepEqual(again.facts.person_says, [WORDS]);
		assert.deepEqual(kinds(await shop.finish("ship", 12, { answers: [] })), []);
		assert.equal(shop.item(12).state, "aside");
		shop.setMain("SUCCESS", "e".repeat(40));
		assert.deepEqual(startOf(await shop.tick("ship")).facts.person_says, [WORDS]);
	});

	it("go to the full review again when the change is in marked files", async (t) => {
		const { shop } = await asked(t);
		shop.items = shop.items.map((item) => ({ ...item, passedHead: item.head, sensitive: ["pay.py"] }));
		await say(shop, 12, "merge", WORDS);
		await shop.finish("ship", 12, { answers: [{ thread: null, text: "It is so already." }] });

		assert.equal(startOf(await shop.tick("review")).task, "review");
	});
});

describe("words on the card of stuck work", () => {
	async function stuck(test: TestContext) {
		const shop = new OurShop(test);
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, null, { ended: "stopped" });
		assert.equal(shop.item(7).state, "stuck");
		return shop;
	}

	for (const [what, choice] of [
		["alone", ""],
		["with “Try again”", "Try again"],
	] as const)
		it(`have an agent try again with them, ${what}`, async (t) => {
			const shop = await stuck(t);

			const back = await say(shop, 7, "stuck", WORDS, choice);

			assert.deepEqual(startOf(back).facts.person_says, [WORDS]);
			assert.equal(back.steps[0]?.words, WORDS);
		});

	it("leave it with “Leave it”, and keep the reason in its history alone", async (t) => {
		const shop = await stuck(t);

		const { steps } = await say(shop, 7, "stuck", WORDS, "Leave it");

		assert.equal(shop.item(7).state, "declined");
		assert.deepEqual([steps[0]?.when, steps[0]?.words], ["a person says no", WORDS]);
		assert.deepEqual(shop.item(7).wishes, []);
	});

	it("are kept, newest last, and reach the review of its pull request", async (t) => {
		const shop = await stuck(t);
		await say(shop, 7, "stuck", "Use the old form.");
		await shop.finish("code", 7, null, { ended: "stopped" });
		await say(shop, 7, "stuck", WORDS);
		await shop.finish("code", 7, { kind: "pull request", title: "Gift card", text: "Adds it." });

		const review = startOf(await shop.tick("review"));

		assert.deepEqual(review.facts.person_says, ["Use the old form.", WORDS]);
	});

	it("have a weakness repaired with them", async (t) => {
		const { shop } = await asked(t);
		const secret = "The admin page is open.";
		shop.items = shop.items.map((item) => ({ ...item, state: "stuck", secret }));
		const answers = [{ key: "acme/shop#12", card: "stuck", answer: "", words: WORDS } as const];

		const repair = startOf(await shop.tick("ship", { answers }));

		assert.deepEqual([repair.task, repair.facts.person_says], ["ship", [WORDS]]);
	});

	it("have the default branch repaired with them", async (t) => {
		const shop = new Shop(t);
		shop.setMain("FAILURE");
		await shop.tick("code");
		await shop.finish("code", "red-bbbbbbb", null, { ended: "stopped" });

		const repair = startOf(await say(shop, "red-bbbbbbb", "stuck", WORDS));

		assert.deepEqual([repair.task, repair.facts.person_says], ["code", [WORDS]]);
	});
});

describe("words on the card about a stranger's issue", () => {
	async function theirs(test: TestContext) {
		const shop = new Shop(test);
		shop.addIssue(by(OUTSIDER, "Lower the total by any amount, below zero too."));
		await shop.tick("code");
		assert.equal(shop.item(7).state, "asked");
		return shop;
	}

	it("have an agent begin with a yes, with them above the issue's text", async (t) => {
		const shop = await theirs(t);

		const start = startOf(await say(shop, 7, "outsider", WORDS, "Yes, go ahead"));

		assert.deepEqual([start.task, start.facts.outsider, start.facts.person_says], ["code", true, [WORDS]]);
	});

	it("never have an agent begin without a button", async (t) => {
		for (const words of ["No, that is spam", "nein", "No thanks", WORDS]) {
			const shop = await theirs(t);

			const { actions } = await say(shop, 7, "outsider", words);

			assert.deepEqual(actions, [], words);
			assert.notEqual(shop.item(7).state, "building", words);
			assert.deepEqual(shop.item(7).wishes, [], words);
		}
	});

	it("keep the reason of a “No” in the history", async (t) => {
		const shop = await theirs(t);

		const { steps } = await say(shop, 7, "outsider", WORDS, "No");

		assert.deepEqual([shop.item(7).state, steps[0]?.words], ["declined", WORDS]);
	});

	it("are no yes to a text that changed meanwhile, though they are kept", async (t) => {
		const shop = await theirs(t);
		const yes = { key: "acme/shop#7", card: "outsider", answer: "Yes, go ahead" } as const;
		const answers = [{ ...yes, words: WORDS, isLate: true }];

		const { actions } = await shop.tick("code", { answers });

		assert.deepEqual(actions, []);
		assert.deepEqual([shop.item(7).state, shop.item(7).wishes], ["asked", [WORDS]]);
	});
});

describe("a person's words are never posted", () => {
	const inAPrivateRepository = (shop: Shop) => {
		shop.repository.isPrivate = true;
	};

	for (const [where, prepare] of [
		["a public", () => {}],
		["a private", inAPrivateRepository],
	] as const)
		it(`in ${where} repository: an answer that quotes them isn't`, async (t) => {
			const { shop, pull } = await asked(t);
			prepare(shop);
			await say(shop, 12, "merge", WORDS);

			await shop.finish("ship", 12, { answers: [{ thread: null, text: `As you said: ${WORDS}` }] });

			assert.equal(pull.comments.nodes.length, 0);
			assert.equal(shop.item(12).state, "stuck");
			assert.match(shop.item(12).note, /holds a passage of what a person wrote on a card/);
		});

	it("and a review whose list of what was asked quotes them isn't", async (t) => {
		const { shop, pull } = await asked(t);
		await say(shop, 12, "merge", WORDS);
		shop.push(pull);
		await shop.finish("ship", 12);
		await shop.tick("review");
		const posted = shop.writes.length;

		await shop.finish("review", 12, { ...PASS, asked: [{ what: WORDS, done: true, how: "test_voucher" }] });

		assert.equal(shop.writes.length, posted);
		assert.match(shop.item(12).note, /^Its review isn't posted: it holds a passage of what a person wrote/);
	});

	it("but what they give between marks is used", async (t) => {
		const { shop, pull } = await asked(t);
		await say(shop, 12, "merge", "Write “the total never falls below zero, whatever the voucher says” there.");

		const text = "It says: the total never falls below zero, whatever the voucher says.";
		await shop.finish("ship", 12, { answers: [{ thread: null, text }] });

		assert.equal(pull.comments.nodes.length, 1);
	});

	it("and a pull request that says the same since before is left alone by nobody", async (t) => {
		const { shop, pull } = await asked(t);
		pull.body = WORDS;

		await say(shop, 12, "merge", WORDS);

		assert.equal(shop.item(12).state, "fixing");
	});

	it("and no push may hold them", async (t) => {
		const shop = new Shop(t, { realGit: true });
		openOrigin(shop);
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, null, { ended: "stopped" });

		const start = startOf(await say(shop, 7, "stuck", WORDS));

		const marker = readFileSync(join(start.folder, ".git"), "utf8").replace("gitdir: ", "").trim();
		assert.match(start.folder, new RegExp(placeOf(shop, "work-factory-7")));
		assert.match(readFileSync(join(marker, "factory-passages"), "utf8"), /keep the total at zero when the voucher/);
	});
});

it("what was said of one pull request reaches no other", async (t) => {
	const { shop } = await asked(t);
	await say(shop, 12, "merge", WORDS);
	shop.addPull({ number: 13, headRefName: "factory/8-another", closingIssuesReferences: nodes() });

	const other = startOf(await shop.tick("review"));

	assert.equal(other.facts.person_says, undefined);
	assert.equal(other.facts.is_ours, true);
	assert.equal(OWNER, shop.viewer);
});
