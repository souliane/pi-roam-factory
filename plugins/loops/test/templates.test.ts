// The instructions of the ready-made loops: what is shipped is what was written, and each keeps the promises of them all.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { moduleOf } from "../../shared/test/module-of.ts";
import { textCode } from "../../shared/texts-module.ts";
import { LOOP_TEMPLATES } from "../contract.ts";
import { readsStrangers } from "../github-guard.ts";
import { FORMER, TEMPLATES } from "../templates.generated.ts";
import { templatesModule } from "../templates.ts";
import { lacking } from "./marks.ts";

const HERE = new URL("../", import.meta.url);
const git = (...args: string[]) => execFileSync("git", args, { cwd: fileURLToPath(HERE), encoding: "utf8" });

it("are in the plugin as they were written (else: npm run templates)", async () => {
	const made = await moduleOf(await templatesModule());
	assert.deepEqual([made.TEMPLATES, made.FORMER], [TEMPLATES, FORMER]);
});

it("stand there line by line, as they are and as they were, so that two changes clash only where they must", async () => {
	const made = await templatesModule();
	const former = Object.values(FORMER).flatMap((each) => each.map(({ text }) => text));
	for (const text of [...Object.values(TEMPLATES), ...former]) assert.ok(made.includes(textCode(text)), text);
});

it("are marked, and what main said of them is kept (else: what this says)", async () => {
	const left = git("merge-base", "HEAD", "origin/main").trim();
	const onMain = git("ls-tree", "--name-only", left, "templates/");
	const read = (path: string) => readFile(new URL(path, HERE), "utf8");
	const all = await readdir(new URL("templates/former/", HERE));
	const inOrder = all.toSorted((a, b) => a.localeCompare(b, "en", { numeric: true }));
	for (const { template } of LOOP_TEMPLATES) {
		const path = `templates/${template}.md`;
		const mine = inOrder.filter((file) => file.startsWith(`${template}.`));
		const former = await Promise.all(mine.map((file) => read(`templates/former/${file}`)));
		const main = onMain.includes(path) ? git("show", `${left}:./${path}`) : undefined;
		assert.equal(lacking(template, await read(path), former, main), undefined);
	}
});

it("show no mark, neither as they are nor as they were", () => {
	const former = Object.values(FORMER).flatMap((each) => each.map(({ text }) => text));
	for (const text of [...Object.values(TEMPLATES), ...former]) assert.ok(!text.includes("<!--"), text);
});

describe("a ready-made text", () => {
	const one = "<!-- Text 1 -->\none\n";
	const two = "<!-- Text 2. Does more by itself than text 1: no -->\ntwo\n";
	const three = (mark: string) => `${mark}three\n`;
	const next = /begin with <!-- Text 3\. Does more by itself than text 2: yes --> or with <!-- Text 3\. .*: no -->\.$/;

	it("changed with its mark as it was is told to keep main's, and the mark it needs now", () => {
		const said = lacking("x", two.replace("two", "three"), [one], two);
		assert.match(said!, /git show origin\/main:plugins\/loops\/templates\/x\.md > .*templates\/former\/x\.2\.md/);
		assert.match(said!, /with <!-- Text 3\. Does more by itself than text 2: yes --> or with .*: no -->, and run/);
	});

	for (const [what, mark] of [
		["with the old number", "<!-- Text 2. Does more by itself than text 1: no -->\n"],
		["without yes or no", "<!-- Text 3. Does more by itself than text 2 -->\n"],
		["without a mark", ""],
	] as const)
		it(`kept and changed, but ${what}, is told what is missing`, () => {
			assert.match(lacking("x", three(mark), [one, two], two)!, next);
		});

	it("is told so of an older one's mark, too", () => {
		const said = lacking("x", two, ["one\n"], two);
		assert.equal(said, "templates/former/x.1.md has to begin with <!-- Text 1 -->.");
	});

	it("lacks nothing when unchanged, new, or changed with all it needs", () => {
		assert.equal(lacking("x", two, [one], two), undefined);
		assert.equal(lacking("x", one, [], undefined), undefined);
		const marked = three("<!-- Text 3. Does more by itself than text 2: yes -->\n");
		assert.equal(lacking("x", marked, [one, two], two), undefined);
	});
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
