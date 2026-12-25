// Who answers a question of an agent at work: the program decides, by what is said of it, by its words and by the change.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { ABOUT, MOST_ANSWERED, rulesTouched, whyAPersonAnswers } from "../../engine/advice.ts";
import { building, commit } from "./one-commit-kit.ts";
import { git } from "./played-git.ts";

const NOTHING = { touched: [], answered: 0 };
const why = (text: string, change: Partial<Parameters<typeof whyAPersonAnswers>[1]> = {}) =>
	whyAPersonAnswers({ about: "how it is built", text }, { ...NOTHING, ...change });

describe("a question of an agent at work", () => {
	it("goes to another agent only where it is about how something is built", () => {
		const open = ABOUT.filter((about) => whyAPersonAnswers({ about, text: "Which way?" }, NOTHING) === null);
		assert.deepEqual(open, ["how it is built"]);
	});

	for (const text of [
		"May the mutation check have 30 minutes instead of 10?",
		"The check's address is replaced by GitHub's own page. How does a repair find the log?",
		"Should the helper stand in cart.py or in a file of its own?",
		"Is the keyboard shortcut tested in the browser?",
	])
		it(`goes to another agent: ${text}`, () => assert.equal(why(text), null));

	for (const [text, what] of [
		["Which price does the page show?", "money"],
		["How should the shop learn that the tax is paid?", "money"],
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

	it("is nothing where only the shop itself changes, and what the repository marked", async (t) => {
		const { github, folder, touched } = await changed(t, { "src/pay/voucher.py": "1", "cart.py": "1" });
		assert.deepEqual(await touched(), []);
		const work = join(github.folder, "work");
		commit(work, { ".factory/look-twice": "src/pay\n" });
		git(work, "push", "--quiet", "origin", "HEAD:main");
		git(folder, "fetch", "--quiet", "origin");
		assert.deepEqual(await touched(), ["src/pay/voucher.py"]);
	});
});
