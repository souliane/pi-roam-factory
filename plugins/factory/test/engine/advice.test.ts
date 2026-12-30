// Who answers a question of an agent at work: the program decides, by what is said of it, by its words and by the change.
// What a written text is said to settle counts only where the program finds its words there.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import {
	ABOUT,
	isWrittenIn,
	MOST_ANSWERED,
	mayBeTaken,
	rulesTouched,
	ruleText,
	SETTLED_BY,
	whyAPersonAnswers,
} from "../../engine/advice.ts";
import { building, commit } from "./one-commit-kit.ts";
import { git } from "./played-git.ts";

const NOTHING = { touched: [], answered: 0 };
const why = (text: string, change: Partial<Parameters<typeof whyAPersonAnswers>[1]> = {}) =>
	whyAPersonAnswers({ about: "how it is built", text }, { ...NOTHING, ...change });

describe("a question of an agent at work", () => {
	it("goes to another agent only where it is about how something is built or what the product does", () => {
		const open = ABOUT.filter((about) => whyAPersonAnswers({ about, text: "Which way?" }, NOTHING) === null);
		assert.deepEqual(open, ["how it is built", "what the product does"]);
	});

	for (const text of [
		"May the mutation check have 30 minutes instead of 10?",
		"The check's address is replaced by GitHub's own page. How does a repair find the log?",
		"Should the helper stand in cart.py or in a file of its own?",
		"Is the keyboard shortcut tested in the browser?",
		"Which price does the page show?",
		"How should the shop learn that the tax is paid?",
		"Is the price rounded for each line or once?",
		"Is a fee or a refund listed on the invoice?",
		"Should we order the lines by date?",
		"May the customer book a table twice?",
		"Should I add a test for how the library is loaded?",
		"Shall I add it to the shared library?",
	])
		it(`goes to another agent: ${text}`, () => assert.equal(why(text), null));

	for (const [text, what] of [
		["May I buy a larger plan?", "spending money"],
		["Shall we purchase it?", "spending money"],
		["Should I just upgrade?", "spending money"],
		["Can we rent a second machine?", "spending money"],
		["Must we subscribe to their service?", "spending money"],
		["Shall I raise the budget?", "spending money"],
		["Do we top up the credit?", "spending money"],
		["Who sees the billing?", "spending money"],
		["Is a paid account needed?", "spending money"],
		["Would a bigger GitHub plan help?", "spending money"],
		["May I add the package `left-pad`?", "a new package"],
		["Shall I install a small date library?", "a new package"],
		["Is bringing in a dependency fine?", "a new package"],
		["Would another library do it better?", "a new package"],
		["Is a new dependency fine?", "a new package"],
		["Do we take an extra package for it?", "a new package"],
		["Which key shall I use?", "access"],
		["Shall I delete the old rows?", "deleting something"],
		["Should old orders be deleted?", "deleting something"],
		["May I publish the package?", "publishing something"],
		["Will you give me a token to measure it?", "access"],
		["Which password does the test use?", "access"],
		["How long does the sign-in last?", "access"],
		["Should the reminder be sent to the customer?", "other people"],
		["Will you merge #132, so that the check can pass?", "a merge"],
		["May I drop the old column?", "deleting something"],
		["May I remove the archived rows for good?", "deleting something"],
		["Truncate the table before the import?", "deleting something"],
		["Should the job purge what is old?", "deleting something"],
		["May the script overwrite the file?", "deleting something"],
		["Does it deploy after the merge?", "publishing something"],
		["Which release is this for?", "publishing something"],
		["May I make the repository visible to everybody?", "publishing something"],
		["Should it notify all users?", "other people"],
		["Which permissions does the job need?", "access"],
		["Does the step belong into .github/workflows/ci.yml?", "what runs by itself"],
		["Who stands in CODEOWNERS for this folder?", "what runs by itself"],
		["Does the cron run at night?", "what runs by itself"],
		["May I turn the check of the certificate off?", "checking less"],
		["May I turn off the check of the certificate?", "checking less"],
		["May I skip the failing test?", "checking less"],
	] as const)
		it(`is a person's: ${text}`, () => assert.equal(why(text), `it speaks of ${what}`));

	it("is a person's where the change touches the rules, and from the third on", () => {
		assert.match(why("Which way?", { touched: [".factory/setup"] }) ?? "", /touches \.factory\/setup/);
		assert.equal(why("Which way?", { answered: MOST_ANSWERED - 1 }), null);
		assert.match(why("Which way?", { answered: MOST_ANSWERED }) ?? "", /2 questions of this work were answered/);
	});

	it("is settled by the word of the other agent only where it is about how something is built", () => {
		const taken = (isFound: boolean) =>
			(["how it is built", "what the product does"] as const).flatMap((about) =>
				SETTLED_BY.filter((by) => mayBeTaken(about, by, isFound)).map((by) => `${about}: ${by}`),
			);
		assert.deepEqual(taken(false), ["how it is built: how it is built here"]);
		assert.deepEqual(taken(true), [
			"how it is built: how it is built here",
			"how it is built: a written text says it",
			"what the product does: a written text says it",
		]);
	});
});

describe("words that a text is said to hold", () => {
	const TEXT = [
		"## Vouchers",
		"",
		"Vouchers run out after a year. Gift cards don't, e.g. the ones",
		"sold in the shop.",
		"- A voucher counts **once** (each basket)",
		"  and is not paid out",
		"- [x] Sold ones count too!",
		"1. Prices are rounded once, on the total.",
		"| Voucher | one full year |",
		"> Nobody is billed twice.",
		"> Not for a gift.",
		"<!-- Vouchers never run out. -->",
		"Do they run out?\r\n`cart` rounds each line. Yes",
	].join("\n");

	for (const words of [
		"Vouchers run out after a year.",
		"Vouchers run out after a year",
		"  Vouchers  run out\nafter a year. ",
		"Gift cards don't, e.g. the ones sold in the shop.",
		"A voucher counts **once** (each basket) and is not paid out",
		"Sold ones count too!",
		"- Sold ones count too!",
		"Prices are rounded once, on the total.",
		"| Voucher | one full year |",
		"Nobody is billed twice. Not for a gift.",
		"Do they run out?",
		"`cart` rounds each line.",
		"Vouchers run out after a year. Gift cards don't, e.g. the ones sold in the shop.",
	])
		it(`are found: ${JSON.stringify(words)}`, () => assert.ok(isWrittenIn(words, [TEXT])));

	for (const [why, words] of [
		["are a piece of a sentence", "run out after a year."],
		["stop in the middle", "Vouchers run out after"],
		["are a few letters", "year"],
		["are a line that goes on in the next one", "Gift cards don't, e.g. the ones"],
		["begin after an abbreviation", "the ones sold in the shop."],
		["are hidden from a reader", "Vouchers never run out."],
		["are other words", "Vouchers run out after two years."],
		["differ in a sign", "Vouchers run out after a year?"],
		["are a sign for any", "Vouchers run .* a year."],
		["are nothing", " \n- "],
	] as const)
		it(`aren't found where they ${why}`, () => assert.ok(!isWrittenIn(words, [TEXT])));

	for (const [what, words, text = words] of [
		["one word of a heading", "Money", "## Money"],
		["one word of an item", "cents", "- cents"],
		["a line of three words", "in whole euros"],
		["three words and a hidden fourth", "in whole euros <!-- only -->"],
		["four signs without a letter or a number", "— — — —"],
	] as const)
		it(`aren't found where they are ${what}`, () => assert.ok(!isWrittenIn(words, [text])));

	for (const [what, words, text = words] of [
		["a line of four words", "Paid in whole euros"],
		["four words with a number among them", "Up to 30 days."],
		["an item", "Vouchers run out after a year.", "- Vouchers run out after a year."],
		["a heading", "Vouchers run out after a year.", "## Vouchers run out after a year."],
		["two sentences of two words each", "Vouchers expire. Nobody pays."],
	] as const)
		it(`are found as ${what}`, () => assert.ok(isWrittenIn(words, [text])));

	it("are looked for in each text by itself", () => {
		const texts = ["Never.", "Sold ones count too."];
		assert.ok(isWrittenIn("Sold ones count too.", texts));
		assert.ok(!isWrittenIn("Never. Sold ones count too.", texts));
		assert.ok(!isWrittenIn("Sold ones count too.", []));
	});
});

describe("what of a change a person looks at", () => {
	async function changed(test: TestContext, files: Readonly<Record<string, string>>) {
		const { github, folder } = await building(test);
		commit(folder, files);
		return { github, folder, touched: () => rulesTouched(github.run, folder, "main") };
	}

	it("is what runs by itself and who is asked, committed or not", async (t) => {
		const { folder, touched } = await changed(t, { "cart.py": "1", ".github/workflows/test.yml": "on: push" });
		assert.deepEqual(await touched(), [".github/workflows/test.yml"]);
		mkdirSync(join(folder, ".factory"));
		writeFileSync(join(folder, ".factory", "setup"), "#!/bin/sh\n");
		writeFileSync(join(folder, "CODEOWNERS"), "* @dana\n");
		assert.deepEqual(
			(await touched()).toSorted((a, b) => a.localeCompare(b)),
			[".factory/setup", ".github/workflows/test.yml", "CODEOWNERS"],
		);
	});

	it("is nothing where only the shop itself changes, also what the repository marked for a second look", async (t) => {
		const { github, folder, touched } = await changed(t, { "src/pay/voucher.py": "1", "cart.py": "1" });
		assert.deepEqual(await touched(), []);
		const work = join(github.folder, "work");
		commit(work, { ".factory/look-twice": "src/pay\n" });
		git(work, "push", "--quiet", "origin", "HEAD:main");
		git(folder, "fetch", "--quiet", "origin");
		assert.deepEqual(await touched(), []);
	});
});

it("a rule file is read as it stands on the branch the work goes to, never as the folder of the work has it", async (t) => {
	const { github, folder } = await building(t);
	const work = join(github.folder, "work");
	const RULES = {
		"AGENTS.md": "Round once.\n",
		"CONTRIBUTING.md": "Test it.\n",
		"README.md": "A shop.\n",
		"docs/shop/vouchers.md": "One year.\n",
		"src/rules.md": "No rule.\n",
		"test/test_cart.py": "assert True\n",
		"docs/conf.py": "YEARS = 1\n",
	};
	commit(work, RULES);
	git(work, "push", "--quiet", "origin", "HEAD:main");
	git(folder, "fetch", "--quiet", "origin");
	commit(folder, { "AGENTS.md": "Never round.\n", "docs/new.md": "Mine.\n" });
	const read = (file: string) => ruleText(github.run, folder, "main", file);

	for (const file of ["AGENTS.md", "CONTRIBUTING.md", "README.md", "docs/shop/vouchers.md"] as const)
		assert.equal(await read(file), RULES[file]);
	for (const file of ["src/rules.md", "test/test_cart.py", "docs/conf.py", "cart.py", "-p", ""])
		assert.equal(await read(file), null);
	for (const file of ["docs/new.md", "docs/../src/rules.md"]) await assert.rejects(read(file), /git/);
});
