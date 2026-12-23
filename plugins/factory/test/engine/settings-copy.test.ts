// The copy of a factory's settings beside its clones, in a real folder: whole or not at all, and only for its user.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	closeSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Program, Ran } from "../../engine/run.ts";
import { newestCopy, writeCopy } from "../../engine/settings-copy.ts";

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "factory-copy-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** As `programs.ts` does it: what a program reads comes from a file. */
const run = async ({ program, args, stdin = "" }: Program): Promise<Ran> => {
	const input = join(root, "input");
	writeFileSync(input, stdin);
	const from = openSync(input, "r");
	const { status, stdout, stderr } = spawnSync(program, args, { stdio: [from, "pipe", "pipe"], encoding: "utf8" });
	closeSync(from);
	return { code: status ?? 127, stdout, stderr };
};

const FILES = [
	{ path: "factory.json", text: "{}\n" },
	{ path: "loops/coding.md", text: "Build it, süß.\n" },
];

const kept = () => join(root, ".factory-settings");

describe("the copy of a factory's settings", () => {
	it("is read as it was written, the newest of those who aren't here any more", async () => {
		assert.equal(await newestCopy(run, root, []), null);
		await writeCopy(run, root, { from: "f1", writtenAt: 1000, files: FILES });
		await writeCopy(run, root, { from: "f2", writtenAt: 2000, files: FILES.slice(0, 1) });
		assert.deepEqual(await newestCopy(run, root, ["f3"]), { from: "f2", writtenAt: 2000, files: FILES.slice(0, 1) });
		const older = await newestCopy(run, root, ["f2"]);
		assert.deepEqual(
			older?.files.toSorted((a, b) => a.path.localeCompare(b.path)),
			FILES,
		);
		assert.equal(await newestCopy(run, root, ["f1", "f2"]), null);
	});

	it("takes the place of the one before, with nothing of it left", async () => {
		await writeCopy(run, root, { from: "f1", writtenAt: 1000, files: FILES });
		await writeCopy(run, root, { from: "f1", writtenAt: 2000, files: FILES.slice(0, 1) });
		assert.deepEqual(readdirSync(kept()), ["f1"]);
		assert.deepEqual(readdirSync(join(kept(), "f1", "loops")), []);
	});

	it("is the one before where a stop came in between, and is whole again the next time", async () => {
		await writeCopy(run, root, { from: "f1", writtenAt: 1000, files: FILES });
		renameSync(join(kept(), "f1"), join(kept(), "f1.old"));
		mkdirSync(join(kept(), "f1.new"));
		writeFileSync(join(kept(), "f1.new", "written"), "3000\n");
		assert.equal((await newestCopy(run, root, []))?.writtenAt, 1000);
		await writeCopy(run, root, { from: "f1", writtenAt: 2000, files: FILES });
		assert.deepEqual(readdirSync(kept()), ["f1"]);
	});

	it("is for its user alone, and follows no link", async () => {
		await writeCopy(run, root, { from: "f1", writtenAt: 1000, files: FILES });
		assert.equal(statSync(kept()).mode % 0o1000, 0o700);
		assert.equal(statSync(join(kept(), "f1", "factory.json")).mode % 0o1000, 0o600);
		writeFileSync(join(root, "secret"), "no");
		symlinkSync(join(root, "secret"), join(kept(), "f1", "loops", "secret.md"));
		const files = (await newestCopy(run, root, []))?.files.map(({ path }) => path) ?? [];
		assert.ok(!files.includes("loops/secret.md"));
		assert.ok(existsSync(join(root, "secret")));
	});
});
