// What a published version said in its changelog stays; what is new has a place of its own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { compared } from "../changelogs.ts";

const folder = mkdtempSync(join(tmpdir(), "factory-changelogs-"));
after(() => rmSync(folder, { recursive: true, force: true }));

function git(...args: readonly string[]): void {
	const ran = spawnSync("git", ["-c", "user.name=a", "-c", "user.email=a@b", ...args], { cwd: folder });
	assert.equal(ran.status, 0, String(ran.stderr));
}

const FIRST = "## [0.0.1]\n\n- Sells tea.\n";
const SECOND = "## [0.0.2]\n\n- Sells bowls.\n";
const NEW = "## [Unreleased]\n\n- Sells spoons.\n";
/** What is wrong once the shop's changelog has these sections. */
const said = (...sections: readonly string[]) => {
	writeFileSync(join(folder, "shop.md"), `# Changelog\n\n${sections.join("\n")}`);
	return compared(folder, ["shop.md", "gone.md"]);
};
const isPublished = (version: string) =>
	`shop.md: [${version}] is published, and its section may not change. What is new goes under "## [Unreleased]" at the top.`;

it("can't be compared where no version has a tag, or there is no git", () => {
	assert.deepEqual(said(FIRST), { versions: 0, faults: [] });
	git("init", "--quiet");
	assert.deepEqual(said(FIRST), { versions: 0, faults: [] });
});

it("keeps each published section, and takes what is new above them", () => {
	said(FIRST);
	git("add", ".");
	git("commit", "--quiet", "-m", "one");
	git("tag", "v0.0.1");
	assert.deepEqual(said(NEW, FIRST), { versions: 1, faults: [] });
	assert.deepEqual(said(SECOND, FIRST), { versions: 1, faults: [] }, "the next version isn't published yet");
	git("commit", "--quiet", "-am", "two");
	git("tag", "v0.0.2");

	assert.deepEqual(said(NEW, SECOND, FIRST), { versions: 2, faults: [] });
	assert.deepEqual(said(`${SECOND}- Sells spoons.\n`, FIRST).faults, [isPublished("0.0.2")]);
	assert.deepEqual(said(SECOND, FIRST.replace("tea", "coffee")).faults, [isPublished("0.0.1")]);
	assert.deepEqual(said(SECOND).faults, [isPublished("0.0.1")], "one that is gone, too");
	assert.deepEqual(said(SECOND, FIRST, SECOND).faults, [isPublished("0.0.2")], "one that is there twice, too");
	assert.deepEqual(said(SECOND, FIRST, "## [0.0.2]\n").faults, [isPublished("0.0.2")]);
	rmSync(join(folder, "shop.md"));
	assert.deepEqual(compared(folder, ["shop.md"]).faults, [isPublished("0.0.1"), isPublished("0.0.2")]);
});

it("finds no published section rewritten in this repository", () => {
	const file = fileURLToPath(new URL("../changelogs.ts", import.meta.url));
	const { status, stdout, stderr } = spawnSync("node", [file], { encoding: "utf8" });
	assert.equal(stderr, "Found 0 errors.\n");
	assert.equal(status, 0);
	assert.match(
		stdout,
		/^(The changelogs, compared with \d+ published versions|No version has a tag in this clone, .+)\.\n$/,
	);
});
