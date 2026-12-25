// A weakness that a review finds: in a private repository a finding like any other, in a public one a person's.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tellsOfAKeyThatGotOut } from "../../engine/privacy.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { FOUND, PublicShop } from "./public-shop.ts";
import { CHANGES, kinds, PASS, Shop, startOf } from "./shop.ts";

const WEAK = {
	text: "Anybody can read another's basket by its number.",
	blocking: true,
	private: true,
	key_got_out: false,
	file: "src/a.py",
	line: 1,
};

describe("a weakness that a review finds", () => {
	it("in our private repository is posted, repaired and answered, and nobody is asked", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		const pull = shop.addPull();
		await shop.tick("review");
		assert.deepEqual(kinds(await shop.finish("review", 12, { ...CHANGES, findings: [WEAK] })), []);
		assert.match(JSON.stringify(shop.writes), /another's basket/);
		assert.deepEqual([shop.item(12).state, shop.item(12).secret, shop.item(12).told], ["findings", null, null]);
		assert.equal(startOf(await shop.tick("ship")).task, "ship");

		shop.push(pull);
		const text = "The security hole is closed: it checks whose basket it is.";
		await shop.finish("ship", 12, { answers: [{ thread: null, text }] });
		assert.match(JSON.stringify(shop.writes), /The security hole is closed/);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		assert.equal(pull.ended, "merged");
	});

	it("that holds nothing up there is told to a person before the merge, and stands nowhere on GitHub", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, { ...PASS, findings: [{ ...WEAK, blocking: false }] });
		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /Told only to you: .*another's basket/);
		assert.doesNotMatch(JSON.stringify(shop.writes), /another's basket/);
	});

	it("that is a key that got out is a person's in private, too, and its value is written nowhere", async (t) => {
		const shop = new Shop(t);
		const token = `ghp_${"a1B2".repeat(9)}`;
		shop.addPull();
		await shop.tick("review");
		const leaked = { ...WEAK, text: `The access token ${token} stands in the code.` };
		assert.deepEqual(kinds(await shop.finish("review", 12, { ...CHANGES, findings: [leaked] })), ["ask"]);
		assert.doesNotMatch(JSON.stringify(shop.writes), /ghp_|access token/);

		const forgot = new Shop(t);
		forgot.addPull();
		await forgot.tick("review");
		const bare = { text: "The log prints the customer's password.", blocking: true };
		assert.deepEqual(kinds(await forgot.finish("review", 12, { ...CHANGES, findings: [bare] })), ["ask"]);
		assert.doesNotMatch(JSON.stringify(forgot.writes), /password/);

		// No list of words knows them all: its review says it, and one that doesn't say counts as yes.
		const text = "tests/fixtures/account.json holds what opens the real shop.";
		assert.ok(!tellsOfAKeyThatGotOut(text));
		for (const key_got_out of [true, undefined]) {
			const other = new Shop(t);
			other.addPull();
			await other.tick("review");
			const { key_got_out: _, ...known } = WEAK;
			const finding = { ...known, text, ...(key_got_out && { key_got_out }) };
			assert.deepEqual(kinds(await other.finish("review", 12, { ...CHANGES, findings: [finding] })), ["ask"]);
			assert.doesNotMatch(JSON.stringify(other.writes), /account\.json/);
		}

		shop.addPull({ number: 14, headRefName: "factory/14-x" });
		await shop.tick("review");
		await shop.finish("review", 14, { ...CHANGES, findings: [{ ...WEAK, text: `Anybody gets in with ${token}.` }] });
		assert.doesNotMatch(JSON.stringify(shop.writes), /ghp_/);
	});

	it("in a public repository, or in a stranger's change, is told to a person alone, as ever", async (t) => {
		const open = new PublicShop(t);
		open.addPull();
		const theirs = new Shop(t);
		theirs.addPull({ ...by(OUTSIDER), headRefName: "voucher" });
		for (const [shop, report] of [
			[open, FOUND],
			[theirs, CHANGES],
		] as const) {
			await shop.tick("review");
			if (shop.item(12).state === "asked") await shop.answer("review", 12, "outsider", "Yes, go ahead");
			const { proof: _, ...said } = { ...report, findings: [WEAK] } as Record<string, unknown>;
			const output = await shop.finish("review", 12, said);
			assert.deepEqual([kinds(output), shop.item(12).state], [["ask"], "stuck"]);
			assert.doesNotMatch(JSON.stringify([shop.writes, shop.item(12).note]), /another's basket/);
		}
	});
});

it("a finding that a key got out is known by its words, and one about other mistakes isn't taken for that", () => {
	for (const text of [
		"The log prints the customer's password.",
		"The API key is hard-coded in src/a.py.",
		"A private key was committed.",
		"The page leaks the session token.",
		"The credentials are readable by anybody.",
		"There is a signing key in the history.",
	])
		assert.ok(tellsOfAKeyThatGotOut(text), text);
	for (const text of [
		"Anybody can read another's basket by its number.",
		"The form takes any price from the browser.",
		"The token is compared without its end.",
		"A login with an empty password goes through.",
		"The key of the cache holds no customer, so one sees another's page.",
	])
		assert.ok(!tellsOfAKeyThatGotOut(text), text);
});
