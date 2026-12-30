// The files of a change that isn't on GitHub yet, with real git.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { broughtBy, changedHere, unreadableIn } from "../../engine/changed-here.ts";
import { placesOf } from "../../engine/privacy.ts";
import { asksIn } from "../../engine/sensitive.ts";
import { git, openOrigin } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";

it("are those of a pull request: added, changed, renamed, removed, and what is no text", async (t) => {
	const github = new PlayedGitHub();
	t.after(() => github.remove());
	const work = openOrigin(github);
	const write = (name: string, text: string | Uint8Array) => writeFileSync(join(work, name), text);
	const long = Array.from({ length: 20 }, (_, at) => `line ${at}`).join("\n");
	write("old name.txt", `${long}\n`);
	write("gone.txt", "1\n");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "Before");
	git(work, "push", "--quiet", "origin", "HEAD:main");
	mkdirSync(join(work, "döner"));
	write("döner/new.txt", "diff --git a/x b/x\n+one\n");
	write("README.md", "# Shop\nmore\n");
	write("picture.png", Uint8Array.of(0, 1, 2, 0, 255));
	git(work, "mv", "old name.txt", "new name.txt");
	git(work, "rm", "--quiet", "gone.txt");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "After");

	const files = await changedHere(github.run, work, { base: "main", head: git(work, "rev-parse", "HEAD") });

	assert.deepEqual(
		files.map(({ name, status, previousName, changes }) => [name, status, previousName, changes]),
		[
			["README.md", "modified", null, 1],
			["döner/new.txt", "added", null, 2],
			["gone.txt", "removed", null, 1],
			["new name.txt", "renamed", "old name.txt", 0],
			["picture.png", "added", null, 0],
		],
	);
	assert.equal(files[1]?.patch, "@@ -0,0 +1,2 @@\n+diff --git a/x b/x\n++one");
	assert.equal(files[4]?.patch, null);
	assert.deepEqual(unreadableIn(files), ["picture.png"]);
	assert.deepEqual(placesOf(["one", "gone", "döner"], broughtBy(files)), [
		"one: döner/new.txt:2",
		"döner: the name of döner/new.txt",
	]);
});

it("gives each file its own lines, also behind a file that becomes a symlink or stops being one", async (t) => {
	const github = new PlayedGitHub();
	t.after(() => github.remove());
	const work = openOrigin(github);
	const write = (name: string, text: string | Uint8Array) => writeFileSync(join(work, name), text);
	const link = (name: string) => {
		rmSync(join(work, name));
		symlinkSync("elsewhere", join(work, name));
	};
	write("a_link", "a\n");
	write("b_picture", Uint8Array.of(0, 1, 2, 0, 255));
	symlinkSync("elsewhere", join(work, "c_file"));
	write("d_price.csv", "item,1\n");
	write("e_last.txt", "old\n");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "Before");
	git(work, "push", "--quiet", "origin", "HEAD:main");
	link("a_link");
	link("b_picture");
	rmSync(join(work, "c_file"));
	write("c_file", "c\n");
	write("d_price.csv", "item,2\n");
	write("e_last.txt", "new\n");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "After");

	const files = await changedHere(github.run, work, { base: "main", head: git(work, "rev-parse", "HEAD") });

	const noEnd = "\\ No newline at end of file";
	assert.deepEqual(
		files.map(({ name, status, patch }) => [name, status, patch]),
		[
			["a_link", "modified", `@@ -1 +0,0 @@\n-a\n@@ -0,0 +1 @@\n+elsewhere\n${noEnd}`],
			["b_picture", "modified", null],
			["c_file", "modified", `@@ -1 +0,0 @@\n-elsewhere\n${noEnd}\n@@ -0,0 +1 @@\n+c`],
			["d_price.csv", "modified", "@@ -1 +1 @@\n-item,1\n+item,2"],
			["e_last.txt", "modified", "@@ -1 +1 @@\n-old\n+new"],
		],
	);
	assert.deepEqual(asksIn(files, ["*.csv"]), [
		"It changes `d_price.csv`, which this repository always asks about:\n-item,1\n+item,2",
	]);
});

it("cuts a patch after a real line break only, not after what a file or a name can hold that looks like one", async (t) => {
	const github = new PlayedGitHub();
	t.after(() => github.remove());
	const work = openOrigin(github);
	const write = (name: string, text: string) => writeFileSync(join(work, name), text);
	// With this setting git writes such a name as it is, in the lines above those of the file.
	git(work, "config", "core.quotePath", "false");
	write("VERSION", "1.4.0\n");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "Before");
	git(work, "push", "--quiet", "origin", "HEAD:main");
	const note = "a\rdiff --git x\u2029diff --git y\u2028diff --git z\u2028@@ -1 +1 @@";
	write("NOTES.md", `${note}\n1.4.1\n`);
	write("N\u2028@@ ", "n\n");
	write("VERSION", "9.0.0\n");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "After");

	const files = await changedHere(github.run, work, { base: "main", head: git(work, "rev-parse", "HEAD") });

	assert.deepEqual(
		files.map(({ name, patch }) => [name, patch]),
		[
			["NOTES.md", `@@ -0,0 +1,2 @@\n+${note}\n+1.4.1`],
			["N\u2028@@ ", "@@ -0,0 +1 @@\n+n"],
			["VERSION", "@@ -1 +1 @@\n-1.4.0\n+9.0.0"],
		],
	);
});
