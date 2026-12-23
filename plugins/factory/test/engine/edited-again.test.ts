// A stranger who changes their text again and again gets nobody a card each time, and no yes ever counts for a text that
// wasn't on the card.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { by, COLLEAGUE, OUTSIDER, type PlayedIssue } from "./played-github.ts";
import { kinds, Shop } from "./shop.ts";

const YES = "Yes, go ahead";
/** A look every ten minutes. */
const LOOKS_A_DAY = 144;

/** #7 by a stranger, with its card. */
async function asked(test: TestContext): Promise<{ readonly shop: Shop; readonly issue: PlayedIssue }> {
	const shop = new Shop(test);
	const issue = shop.addIssue(by(OUTSIDER, "A card."));
	assert.deepEqual(kinds(await shop.tick("code")), ["ask"]);
	return { shop, issue };
}

function textOf({ actions }: TickOutput): string {
	return actions.flatMap((action) => (action.type === "ask" ? [action.text] : [])).join("\n");
}

describe("a stranger's text that changes under its open card", () => {
	it("brings one new card a day, however often it changes", async (t) => {
		const { shop, issue } = await asked(t);
		const seen: string[] = [];
		for (let look = 1; look < 3 * LOOKS_A_DAY; look++) {
			issue.body = `Wish ${look}`;
			seen.push(...kinds(await shop.tick("code")));
		}
		assert.deepEqual(seen, ["withdraw", "ask", "withdraw", "ask"]);
	});

	it("says so meanwhile, and a yes to the old one brings the new text at once and starts nothing", async (t) => {
		const { shop, issue } = await asked(t);
		assert.equal(shop.item(7).outdated, false);
		issue.body = "Another wish.";
		assert.deepEqual((await shop.tick("code")).actions, []);
		const { outdated, note } = shop.item(7);
		assert.ok(outdated);
		assert.equal(
			note,
			"Its author changed it after you were asked. A yes to the old text only brings you the new one.",
		);

		const again = await shop.answer("code", 7, "outsider", YES);
		assert.deepEqual(kinds(again), ["ask"]);
		assert.match(textOf(again), /Another wish\./);
		assert.equal(shop.item(7).outdated, false);
		assert.deepEqual(kinds(await shop.answer("code", 7, "outsider", YES)), ["start"]);
	});

	it("ends with a no as ever, and is asked about the day after when it is closed and opened again", async (t) => {
		const { shop, issue } = await asked(t);
		issue.body = "Another wish.";
		await shop.answer("code", 7, "outsider", "No");
		assert.equal(shop.item(7).state, "declined");

		issue.open = false;
		await shop.tick("code");
		issue.open = true;
		for (let look = 0; look < LOOKS_A_DAY - 3; look++) assert.deepEqual((await shop.tick("code")).actions, []);
		assert.deepEqual(kinds(await shop.tick("code")), ["ask"]);
	});
});

it("a pull request that is closed and opened again brings no second card the same day", async (t) => {
	const shop = new Shop(t);
	const pull = shop.addPull({ ...by(OUTSIDER), headRefName: "fix" });
	await shop.tick("review");
	pull.ended = "closed";
	assert.deepEqual(kinds(await shop.tick("review")), ["withdraw"]);
	pull.ended = null;
	assert.deepEqual((await shop.tick("review")).actions, []);
	assert.equal(shop.item(12).note, "You were asked about it already. The next card comes a day after the last one.");

	for (let look = 0; look < LOOKS_A_DAY - 3; look++) assert.deepEqual((await shop.tick("ship")).actions, []);
	assert.deepEqual(kinds(await shop.tick("review")), ["ask"]);
});

it("the card goes by itself once its author may write to the repository", async (t) => {
	const shop = new Shop(t);
	shop.permissions[COLLEAGUE] = "read";
	shop.addIssue(by(COLLEAGUE));
	await shop.tick("code");
	shop.permissions[COLLEAGUE] = "write";
	assert.deepEqual(kinds(await shop.tick("code")), ["withdraw", "start"]);
});
