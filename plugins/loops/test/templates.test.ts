// The instructions of the ready-made loops: what is shipped is what was written, and each keeps the promises of them all.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moduleOf } from "../../shared/test/module-of.ts";
import { LOOP_TEMPLATES } from "../contract.ts";
import { readsStrangers } from "../github-guard.ts";
import { TEMPLATES } from "../templates.generated.ts";
import { templatesModule } from "../templates.ts";

it("are in the plugin as they were written (else: npm run templates)", async () => {
	assert.deepEqual((await moduleOf(await templatesModule())).TEMPLATES, TEMPLATES);
});

it("tidies every day, at an hour that no other ready-made loop has", () => {
	const { when } = LOOP_TEMPLATES.find(({ template }) => template === "tidy-issues")!;
	assert.equal(when.days.length, 7);
	const others = LOOP_TEMPLATES.filter(({ template }) => template !== "tidy-issues").map((each) => each.when.at);
	assert.ok(!others.includes(when.at), when.at);
});

it("the one that tidies does so in a private repository only, and writes the line before it closes", () => {
	const text = TEMPLATES["tidy-issues"]!.replaceAll(/\s+/g, " ");
	assert.match(text, /says private, do it yourself\. Everywhere else change nothing/);
	assert.match(text, /its line in “Later” first\. Then close it as “not planned”/);
	// A link to an issue in a closing comment is refused by the shell, which lets a number through.
	assert.match(text, /name an issue or a pull request by its number/);
	assert.ok(readsStrangers('gh issue close 5 --comment "Done by https://github.com/acme/shop/pull/3"'));
	assert.ok(!readsStrangers('gh issue close 5 --reason "not planned" --comment "See #3 and #12"'));
});

it("the one that tidies changes nothing but issues, and leaves a fault that only looks repaired to the person", () => {
	const text = TEMPLATES["tidy-issues"]!.replaceAll(/\s+/g, " ");
	// Its shell lets a pull request be closed or merged, and its folder may hold work that isn't committed.
	assert.match(text, /change anything but issues: no file of the repository, no branch, no pull request/);
	assert.match(text, /Never switch the branch of the folder you work in: run a check in a copy of the default branch/);
	assert.match(text, /Leave open,.* a fault that looks repaired in the code but whose check you couldn't run/);
	assert.match(text, /whose check you couldn't run, which you hand in for the person to decide/);
});

it("the one that tidies puts its count after what a person has to decide, and as the title where nothing is left", () => {
	const text = TEMPLATES["tidy-issues"]!.replaceAll(/\s+/g, " ");
	assert.match(text, /all of it in one line as the `title`/);
	assert.match(text, /Else what they have to decide, each with its link, and that line at the end\./);
});

for (const { template } of LOOP_TEMPLATES)
	describe(template, () => {
		const text = TEMPLATES[template] ?? "";

		it("says what it never does, when it is done and what it hands in, in at most 60 lines", () => {
			for (const part of ["**Never**", "**Done** means", "**Hand in**"]) assert.ok(text.includes(part), part);
			assert.ok(text.split("\n").length <= 60);
		});

		it("says what to tell when there is nothing", () => {
			assert.match(text, /in\s+one\s+line|nothing\s+new/);
		});

		if (template !== "press-review")
			it("asks for a repository where it has none", () => {
				assert.match(text, /If\s+the\s+folder\s+you\s+work\s+in\s+is\s+no\s+repository/);
			});
	});
