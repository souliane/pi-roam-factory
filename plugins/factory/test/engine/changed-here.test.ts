// The files of a change that isn't on GitHub yet, with real git.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { broughtBy, changedHere, unreadableIn } from "../../engine/changed-here.ts";
import { placesOf } from "../../engine/privacy.ts";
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
