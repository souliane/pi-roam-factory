// What was skipped is said, by every plugin's tests.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import { pluginFolders, ROOT } from "../repository.ts";
import report, { skippedIn, skippedWords } from "../skipped.ts";

const REPORTER = new URL("../skipped.ts", import.meta.url).href;

describe("what a test run skipped", () => {
	it("is said with its files and reasons, and written down for who asks", async (t) => {
		const folder = await mkdtemp(join(tmpdir(), "skipped-"));
		t.after(() => rm(folder, { recursive: true }));
		const lines = [
			'import { it } from "node:test";',
			'it("a", { skip: "no browser" }, () => {});',
			'it("b", { skip: "no browser" }, () => {});',
			"it.skip('c', () => {});",
			'it("d", () => {});',
		];
		await writeFile(join(folder, "a.test.mjs"), lines.join("\n"));
		const list = join(folder, "list");
		const { NODE_TEST_CONTEXT: _inner, ...env } = process.env;
		const { stdout } = spawnSync("node", ["--test", `--test-reporter=${REPORTER}`, "a.test.mjs"], {
			cwd: folder,
			env: { ...env, SKIPPED_TO: list },
			encoding: "utf8",
		});
		const words = [
			"3 skipped, so nobody knows whether they pass:",
			"  2 in a.test.mjs: no browser",
			"  1 in a.test.mjs: no reason given",
			"",
		].join("\n");
		assert.equal(stdout, words);
		assert.equal(skippedWords(skippedIn(await readFile(list, "utf8"))), words);
	});

	it("is only what was skipped, whatever else a run tells", async (t) => {
		const folder = await mkdtemp(join(tmpdir(), "skipped-"));
		t.after(() => rm(folder, { recursive: true }));
		const list = join(folder, "list");
		const before = process.env.SKIPPED_TO;
		t.after(() => {
			if (before === undefined) delete process.env.SKIPPED_TO;
			else process.env.SKIPPED_TO = before;
		});
		process.env.SKIPPED_TO = list;
		const place = {
			name: "a",
			nesting: 0,
			testNumber: 1,
			details: { duration_ms: 1 },
			file: join(process.cwd(), "a.test.ts"),
		};
		const told = Readable.from([
			{ type: "test:start", data: place },
			{ type: "test:pass", data: place },
			{ type: "test:pass", data: { ...place, skip: "no browser" } },
			{ type: "test:pass", data: { ...place, skip: true } },
		]);
		const said: string[] = [];
		for await (const words of report(told)) said.push(words);
		assert.deepEqual(said, [
			"2 skipped, so nobody knows whether they pass:\n  1 in a.test.ts: no browser\n  1 in a.test.ts: no reason given\n",
		]);
		assert.deepEqual(skippedIn(await readFile(list, "utf8")), [
			{ file: "a.test.ts", why: "no browser" },
			{ file: "a.test.ts", why: "no reason given" },
		]);
	});

	it("is nothing to speak of when every test ran", () => assert.equal(skippedWords([]), ""));

	it("is said by the tests of every plugin", async () => {
		for (const folder of await pluginFolders()) {
			const { scripts }: { readonly scripts: Readonly<Record<string, string>> } = JSON.parse(
				await readFile(join(ROOT, folder, "package.json"), "utf8"),
			);
			for (const name of ["test", "test:page"])
				assert.match(
					scripts[name] ?? "",
					/--test-reporter=\.\.\/\.\.\/scripts\/quality\/skipped\.ts /,
					`${folder}: ${name}`,
				);
		}
	});
});
