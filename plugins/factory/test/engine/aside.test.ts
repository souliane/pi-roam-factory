// Work that didn't come out steps aside: it is tried again by itself, and only then one card asks for all of it.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { asideBeside } from "../../engine/after.ts";
import { goesOn } from "../../engine/next.ts";
import type { Loop } from "../../engine/shapes.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const SIX_HOURS = 6 * 60;
const NO_REPAIR = new Set<string>();

/** #7 with an agent that brought nothing, twice. */
async function aside(test: TestContext, numbers: readonly number[] = [7]): Promise<Shop> {
	const shop = new Shop(test);
	for (const number of numbers) shop.addIssue({ number, title: `Wish ${number}` });
	await shop.tick("code");
	await bringNothing(shop, numbers);
	assert.deepEqual(
		numbers.map((number) => shop.item(number).state),
		numbers.map(() => "aside"),
	);
	return shop;
}

async function bringNothing(shop: Shop, numbers: readonly number[] = [7]) {
	for (const number of numbers) {
		await shop.finish("code", number);
		if (shop.item(number).state === "building") await shop.finish("code", number);
	}
}

/** One look, so many minutes after the last. */
async function lookAfter(shop: Shop, minutes: number, loop: Loop = "code") {
	const before = shop.minutesATick;
	shop.minutesATick = minutes;
	const output = await shop.tick(loop);
	shop.minutesATick = before;
	return output;
}

/** Until every second try is used up; answers what the last look brought. */
async function triedInVain(shop: Shop, numbers?: readonly number[]) {
	for (const _ of [1, 2]) {
		await lookAfter(shop, SIX_HOURS);
		await bringNothing(shop, numbers);
	}
	// The last one, which waits for nothing.
	await shop.tick("code");
	await bringNothing(shop, numbers);
	return shop.tick("code");
}

describe("work that didn't come out", () => {
	it("steps aside without a card, and says why and what comes next", async (t) => {
		const shop = await aside(t);

		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.equal(
			shop.item(7).note,
			"2 sessions ended without a pull request. Tried again by itself once the default branch moves on, or after six hours.",
		);
	});

	it("is tried again as soon as the default branch moves on, by an agent that knows how the last one ended", async (t) => {
		const shop = await aside(t);
		shop.setMain("SUCCESS", "d".repeat(40));

		const [start] = (await shop.tick("code")).actions;

		assert.ok(start?.type === "start");
		assert.equal(start.facts.earlier_try_ended, "2 sessions ended without a pull request.");
		await shop.finish("code", 7);
		assert.equal(shop.item(7).state, "aside", "one agent, not all tries once again");
	});

	it("is tried again after six hours where nothing moved, not before", async (t) => {
		const shop = await aside(t);

		assert.deepEqual(kinds(await lookAfter(shop, SIX_HOURS - 1)), []);
		assert.deepEqual(kinds(await lookAfter(shop, 1)), ["start"]);
	});

	it("waits the six hours before its second try, however often the default branch moves", async (t) => {
		const shop = await aside(t);
		shop.setMain("SUCCESS", "d".repeat(40));
		await shop.tick("code");
		await bringNothing(shop);
		shop.setMain("SUCCESS", "e".repeat(40));

		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.match(shop.item(7).note, /Tried once more by itself after six hours\.$/);
		assert.deepEqual(kinds(await lookAfter(shop, SIX_HOURS)), ["start"]);
	});

	it("is tried a last time at once, by an agent that knows every reason and goes another way", async (t) => {
		const shop = await aside(t);
		await lookAfter(shop, SIX_HOURS);
		await bringNothing(shop);
		const [second] = (await lookAfter(shop, SIX_HOURS)).actions;
		assert.ok(second?.type === "start");
		assert.equal(second.facts.last_try, undefined);
		const output = await shop.finish("code", 7);
		assert.match(shop.item(7).note, /A fresh agent looks for another way now\.$/);
		assert.deepEqual([...goesOn("code", output, 1).loops], ["code"]);

		shop.items = shop.items.map((item) => ({
			...item,
			whyAside: `The branch was gone. Before that: ${item.whyAside}`,
		}));
		const [last] = (await shop.tick("code")).actions;
		assert.ok(last?.type === "start");
		assert.equal(last.facts.last_try, true);
		assert.equal(
			last.facts.earlier_try_ended,
			"The branch was gone. Before that: 2 sessions ended without a pull request.",
		);
		await bringNothing(shop);
		assert.equal(
			shop.item(7).whyAside,
			"2 sessions ended without a pull request. Before that: The branch was gone.",
			"each once, the newest first",
		);
	});

	it("waits for nothing while the default branch is red, since nothing is merged then", async (t) => {
		const shop = await aside(t);
		await triedInVain(shop);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		shop.setMain("FAILURE");
		await shop.tick("code");
		const red = "red-bbbbbbb";
		for (const _ of [1, 2, 3]) {
			while (shop.item(red).state === "building") await shop.finish("code", red);
			await shop.tick("code");
		}

		assert.deepEqual([shop.item(red).state, shop.item(red).secondTries], ["stuck", 2]);
		assert.deepEqual([shop.item(7).state, shop.item(red).alsoAsked], ["stuck", []], "though another card is open");
	});

	it("has a red default branch's card wait for nobody else's last try", async (t) => {
		const shop = await aside(t, [7, 8]);
		await lookAfter(shop, SIX_HOURS);
		await bringNothing(shop, [7, 8]);
		await lookAfter(shop, SIX_HOURS);
		assert.deepEqual([shop.item(7).state, shop.item(7).secondTries], ["building", 2]);
		const main = { ...shop.item(8), key: "red-main", kind: "main" as const, number: null, state: "aside" as const };
		const about = asideBeside(main, shop.items, NO_REPAIR);

		assert.deepEqual(about, { alsoAside: [], mayAskAboutAside: true });
		assert.deepEqual(
			asideBeside(shop.item(8), [...shop.items, { ...main, secondTries: 2 }], NO_REPAIR).alsoAside,
			[],
		);
	});

	it("waits for another's card also on a branch called like a repair of main that isn't the factory's", async (t) => {
		const shop = await aside(t, [7, 8]);
		const asked = { ...shop.item(7), state: "stuck" as const, alsoAsked: [] };
		const theirs = { ...shop.item(8), kind: "pull" as const, branch: "factory/red-1234567" };

		assert.equal(asideBeside(theirs, [asked, theirs], NO_REPAIR).mayAskAboutAside, false);
		assert.equal(asideBeside(theirs, [asked, theirs], new Set([theirs.key])).mayAskAboutAside, true);
	});

	it("is merged a moment later where GitHub puts it off once, though its review was a second try", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12);
		await shop.finish("review", 12);
		await lookAfter(shop, SIX_HOURS, "review");
		await shop.finish("review", 12, PASS);

		assert.deepEqual([shop.item(12).state, shop.item(12).tries], ["ready", 0]);
	});

	it("goes on at once with a new commit, as all work does", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12);
		await shop.finish("review", 12);
		assert.equal(shop.item(12).state, "aside");
		shop.push(pull);

		assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	});

	it("is repaired, not reviewed again, where its review stands", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");
		await shop.finish("ship", 12);
		await shop.finish("ship", 12);
		assert.equal(shop.item(12).state, "aside");

		const [start] = (await lookAfter(shop, SIX_HOURS, "ship")).actions;

		assert.ok(start?.type === "start");
		assert.equal(start.task, "ship");
	});

	it("is tried again at once when a person wants it first", async (t) => {
		const shop = await aside(t);
		shop.first = ["acme/shop#7"];
		await shop.tick("code");

		assert.deepEqual([shop.item(7).state, shop.item(7).secondTries], ["building", 1]);
	});

	it("stays where it is while a person holds it", async (t) => {
		const shop = await aside(t);
		shop.onHold = ["acme/shop#7"];

		assert.deepEqual(kinds(await lookAfter(shop, SIX_HOURS)), []);
		assert.equal(shop.item(7).state, "aside");
	});
});

describe("the card about what stepped aside", () => {
	it("comes after three more tries in vain, and names what is wrong", async (t) => {
		const shop = await aside(t);

		const [ask] = (await triedInVain(shop)).actions;

		assert.ok(ask?.type === "ask");
		assert.equal(
			ask.text,
			"#7 “Wish 7” in acme/shop is stuck. It was tried again three times by itself. Shall an agent try once more? " +
				"If you do nothing, no agent tries again by itself.\n\n2 sessions ended without a pull request.",
		);
	});

	it("is one for all of them, and its yes is a yes to each", async (t) => {
		const shop = await aside(t, [7, 8, 9]);

		const { actions } = await triedInVain(shop, [7, 8, 9]);

		assert.deepEqual(
			actions.map(({ type }) => type),
			["ask"],
		);
		const [ask] = actions;
		assert.ok(ask?.type === "ask");
		assert.match(
			ask.text,
			/^3 pieces of work in acme\/shop are stuck\.[^\n]*\? If you do nothing, no agent tries again/,
		);
		for (const number of [7, 8, 9]) assert.match(ask.text, new RegExp(`- #${number} “Wish ${number}”: 2 sessions`));
		assert.deepEqual(kinds(await shop.tick("code")), [], "no second card while it is open");

		const asked = [7, 8, 9].find((number) => shop.item(number).state === "stuck");
		assert.ok(asked !== undefined);
		const { actions: begun } = await shop.answer("code", asked, "stuck", "Try again");
		const { actions: then } = await shop.tick("code");
		assert.deepEqual(
			[...begun, ...then].map(({ type }) => type),
			["start", "start", "start"],
		);
		assert.deepEqual(
			[7, 8, 9].map((number) => shop.item(number).secondTries),
			[0, 0, 0],
		);
	});

	it("leaves all of them after a no", async (t) => {
		const shop = await aside(t, [7, 8]);
		await triedInVain(shop, [7, 8]);
		const asked = shop.item(7).state === "stuck" ? 7 : 8;

		await shop.answer("code", asked, "stuck", "Leave it");

		assert.deepEqual([shop.item(7).state, shop.item(8).state], ["declined", "declined"]);
	});

	it("goes with its answer to none that stepped aside after it was asked", async (t) => {
		const shop = await aside(t, [7]);
		await triedInVain(shop);
		shop.addIssue({ number: 8, title: "Wish 8" });
		await shop.tick("code");
		await bringNothing(shop, [8]);
		shop.items = shop.items.map((item) => (item.number === 8 ? { ...item, secondTries: 3 } : item));

		await shop.answer("code", 7, "stuck", "Leave it");

		assert.notEqual(shop.item(8).state, "declined");
	});
});

describe("words on the card about all that stepped aside", () => {
	it("reach the agent of each that it named", async (t) => {
		const shop = await aside(t, [7, 8]);
		await triedInVain(shop, [7, 8]);
		await shop.tick("code", {
			answers: [{ key: shop.item(7).key, card: "stuck", answer: "", words: "Use the old cart for #8." }],
		});

		const wishes = [7, 8].map((number) => shop.item(number).wishes);
		assert.deepEqual(wishes, [["Use the old cart for #8."], ["Use the old cart for #8."]]);
	});

	it("start nobody without a button while it names a stranger's", async (t) => {
		const shop = new Shop(t);
		shop.addIssue({ number: 7 });
		shop.addIssue({ number: 8, ...by(OUTSIDER) });
		await shop.tick("code");
		await shop.answer("code", 8, "outsider", "Yes, go ahead");
		await bringNothing(shop, [7, 8]);
		const { actions } = await triedInVain(shop, [7, 8]);

		const ask = actions.find((action) => action.type === "ask");
		assert.match(ask?.text ?? "", /#8/);
		assert.equal(ask?.wordsDecide, undefined);
		await shop.tick("code", {
			answers: [{ key: shop.item(7).key, card: "stuck", answer: "", words: "Try it with the old cart." }],
		});
		assert.deepEqual([shop.item(7).state, shop.item(8).state], ["declined", "declined"]);
	});
});

it("the card's answer reaches none that stepped aside in the very look that asked", async (t) => {
	const shop = await aside(t, [7, 8]);
	await triedInVain(shop, [7, 8]);
	const { since } = shop.item(7);
	shop.items = shop.items.map((item) => (item.number === 8 ? { ...item, since } : { ...item, alsoAsked: [] }));
	await shop.answer("code", 7, "stuck", "Leave it");

	assert.deepEqual([shop.item(7).state, shop.item(8).secondTries], ["declined", 3]);
	assert.notEqual(shop.item(8).state, "declined");
});

it("a review that passes at last leaves nothing of it behind on the way to the merge", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12);
	await shop.finish("review", 12);
	await lookAfter(shop, SIX_HOURS, "review");
	await shop.finish("review", 12, PASS);

	assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
	assert.equal(shop.item(12).state, "asked-to-merge");
});
