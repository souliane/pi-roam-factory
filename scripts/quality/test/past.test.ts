// A change begins where both sides grew apart, and a main that was written anew has no change to judge.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { noPast, sharedPast } from "../past.ts";

const folder = mkdtempSync(join(tmpdir(), "factory-past-"));
after(() => rmSync(folder, { recursive: true, force: true }));

const ME = { GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@b", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@b" };

function git(...args: readonly string[]): string {
	const ran = spawnSync("git", args, { cwd: folder, encoding: "utf8", env: { ...process.env, ...ME } });
	assert.equal(ran.status, 0, ran.stderr);
	return ran.stdout.trim();
}

function commit(text: string): string {
	git("commit", "--quiet", "--allow-empty", "-m", text);
	return git("rev-parse", "HEAD");
}

const UNKNOWN = "1".repeat(40);

it("is found from any commit both grew from, and not where the history was written anew", () => {
	git("init", "--quiet");
	const first = commit("one");
	const old = commit("two");
	git("checkout", "--quiet", "-b", "change", first);
	const change = commit("three");
	assert.equal(sharedPast(old, change, folder), first);

	git("checkout", "--quiet", "--orphan", "anew");
	const anew = commit("all of it");
	assert.equal(sharedPast(old, anew, folder), null);
	assert.equal(sharedPast(UNKNOWN, anew, folder), null);
});

it("finds no fault in a change of nothing", () => {
	const program = fileURLToPath(new URL("../commit.ts", import.meta.url));
	const { status, stderr } = spawnSync("node", [program, "since", "HEAD"], { encoding: "utf8" });
	assert.deepEqual([status, stderr], [0, ""]);
});

it("holds back no commit whose past isn't there, and says so", () => {
	const program = fileURLToPath(new URL("../commit.ts", import.meta.url));
	const { status, stdout } = spawnSync("node", [program, "since", UNKNOWN], { encoding: "utf8" });
	assert.deepEqual([status, stdout.trim()], [0, noPast(UNKNOWN)]);
});
