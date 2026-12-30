// A test file's folder on the disk (`plugins/shared/test/on-disk.ts`): deleted at its end, or by the next run where its own
// was killed, also where a folder in it can't be written to.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "../repository.ts";

// A copy that is told of a Chromium from a snap keeps its runs beside itself: the real ones stay out of this.
const folder = mkdtempSync(join(tmpdir(), "factory-on-disk-"));
const runs = join(folder, ".test-runs");
const helper = join(folder, "plugins/shared/test/on-disk.ts");
mkdirSync(join(helper, ".."), { recursive: true });
copyFileSync(join(ROOT, "plugins/shared/test/on-disk.ts"), helper);
after(() => {
	spawnSync("chmod", ["-R", "u+w", folder]);
	rmSync(folder, { recursive: true, force: true });
});

/** Runs `code` as a test file that has a folder of its own. */
function testFile(code: string) {
	const args = ["--import", pathToFileURL(helper).href, "--eval", code];
	const env = { ...process.env, CHROMIUM_BIN: "/snap/bin/chromium" };
	return spawnSync(process.execPath, args, { env, encoding: "utf8", timeout: 30_000 });
}

/** `at`, with a folder in it that can't be written to. */
function withLocked(at: string): string {
	const locked = join(at, "locked");
	mkdirSync(locked, { recursive: true });
	writeFileSync(join(locked, "file"), "");
	chmodSync(locked, 0o555);
	return at;
}

it("deletes what a run that is gone left, read-only folders too, and changes nothing a link leads to", () => {
	const gone = withLocked(join(runs, String(spawnSync(process.execPath, ["--eval", ""]).pid)));
	const going = withLocked(join(runs, String(process.pid)));
	const outside = withLocked(join(folder, "outside"));
	symlinkSync(outside, join(gone, "link"));
	const { status, stderr } = testFile("");
	assert.equal(status, 0, stderr);
	assert.equal(existsSync(gone), false);
	for (const kept of [going, outside]) assert.match(statSync(join(kept, "locked")).mode.toString(8), /555$/);
});

it("deletes its own folder at the end, read-only folders too", () => {
	const { status, stdout, stderr } = testFile(`
		const { chmodSync, mkdirSync, writeFileSync } = require("node:fs");
		const locked = process.env.TMPDIR + "/locked";
		mkdirSync(locked);
		writeFileSync(locked + "/file", "");
		chmodSync(locked, 0o555);
		process.stdout.write(process.env.TMPDIR);
	`);
	assert.equal(status, 0, stderr);
	assert.ok(stdout.startsWith(runs), stdout);
	assert.equal(existsSync(stdout), false);
});
