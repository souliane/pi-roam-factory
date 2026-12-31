// Which changed lines no test runs, and which packages are too new.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addedLines, functionsIn, judgedLines } from "../changed-lines.ts";
import { inexact, isAsPublished, isTooNew } from "../package-age.ts";

const DIFF = `diff --git a/plugins/x/a.ts b/plugins/x/a.ts
--- a/plugins/x/a.ts
+++ b/plugins/x/a.ts
@@ -3,0 +4,2 @@ function a() {
+one();
+two();
@@ -9 +11 @@
-old();
+three();
@@ -20,2 +21,0 @@
-gone();
-gone();
`;

describe("the changed lines", () => {
	it("are the added ones", () => {
		assert.deepEqual([...addedLines(DIFF)], ["plugins/x/a.ts:4", "plugins/x/a.ts:5", "plugins/x/a.ts:11"]);
	});

	it("that never ran are told, those of other files and older ones aren't", () => {
		const report = {
			"/repo/plugins/x/b.ts": counts({ 4: 0 }),
			"/repo/plugins/x/a.ts": counts({ 4: 1, 5: 0, 9: 0, 11: 0 }),
		};
		assert.deepEqual(judgedLines(report, "/repo", addedLines(DIFF)), {
			all: 3,
			notRun: ["plugins/x/a.ts:5", "plugins/x/a.ts:11"],
		});
	});

	it("are judged only where they are counted", () => {
		const nothing = { all: 0, notRun: [] };
		assert.deepEqual(judgedLines({ "/repo/docs.md": counts({}) }, "/repo", addedLines(DIFF)), nothing);
		assert.deepEqual(judgedLines({}, "/repo", addedLines("")), nothing);
	});

	// A built facet counts what the build left out of it as run, which hides the function where it never ran.
	it("inside a function that never ran are told, however often they are counted", () => {
		const lines = new Set([1, 2, 3, 4, 5, 6, 7].map((line) => `a.ts:${line}`));
		const judged = (...functions: readonly Fn[]) => {
			const file = counts({ 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4 }, functions);
			return judgedLines({ "/repo/a.ts": file }, "/repo", lines).notRun;
		};
		assert.deepEqual(judged(["open", 2, 5, 0]), ["a.ts:2", "a.ts:3", "a.ts:4"]);
		assert.deepEqual(judged(["short", 2, 3, 0]), ["a.ts:2"]);
		assert.deepEqual(judged(["line", 2, 2, 0]), ["a.ts:2"]);
		// Counted by itself and built: it ran if either says so, and reaches as far as both say.
		assert.deepEqual(judged(["open", 2, 5, 0], ["o", 2, 5, 1]), []);
		assert.deepEqual(judged(["open", 2, 6, 0], ["o", 2, 4, 0]), ["a.ts:2", "a.ts:3"]);
		assert.deepEqual(judged(["(empty-report)", 1, 7, 0], ["<instance_members_initializer>", 1, 7, 0]), []);
	});
});

/** A function: its name, its first and last line, and how often it ran. */
type Fn = readonly [string, number, number, number];

/** What the report says of one file: how often each line ran, and each function. */
function counts(lines: Readonly<Record<number, number>>, functions: readonly Fn[] = []) {
	const all = Object.entries(lines);
	return {
		statementMap: Object.fromEntries(all.map(([line], id) => [id, { start: { line: Number(line) } }])),
		s: Object.fromEntries(all.map(([, ran], id) => [id, ran])),
		fnMap: Object.fromEntries(
			functions.map(([name, start, end], id) => [id, { name, loc: { start: { line: start }, end: { line: end } } }]),
		),
		f: Object.fromEntries(functions.map(([, , , ran], id) => [id, ran])),
	};
}

describe("the functions", () => {
	it("count once where a file ran by itself and in a built facet, and as run if either did", () => {
		const twice = counts({}, [
			["open", 3, 5, 2],
			["close", 9, 11, 0],
			["t", 3, 5, 0],
			["n", 9, 11, 0],
		]);
		const report = { "/repo/a.ts": twice, "/repo/b.ts": counts({}, [["b", 9, 9, 1]]) };
		assert.deepEqual(functionsIn(report, "/repo"), { all: 3, notRun: ["a.ts:9"] });
	});
});

describe("a package", () => {
	const now = Date.parse("2026-12-22T12:00:00Z");
	for (const [what, name, published, tooNew] of [
		["a week old", "knip", "2026-12-15T12:00:00Z", false],
		["a second younger", "knip", "2026-12-15T12:00:01Z", true],
		["of an unknown day", "knip", undefined, true],
		["of Pi Roam", "@earendil-works/pi-roam", "2026-12-21T12:00:00Z", false],
	] as const)
		it(`${what} is ${tooNew ? "too new" : "fine"}`, () => assert.equal(isTooNew(name, published, now), tooNew));
});

it("a package is what npm has under its name only with the same address and checksum", () => {
	const tarball = "https://registry.npmjs.org/is-number/-/is-number-7.0.0.tgz";
	const dist = { tarball, integrity: "sha512-a" };
	assert.equal(isAsPublished({ resolved: tarball, integrity: "sha512-a" }, dist), true);
	assert.equal(isAsPublished({ resolved: tarball.replaceAll("number", "odd"), integrity: "sha512-a" }, dist), false);
	assert.equal(isAsPublished({ resolved: tarball, integrity: "sha512-b" }, dist), false);
	assert.equal(isAsPublished({ resolved: tarball }, { tarball }), false, "without a checksum nobody knows");
	assert.equal(isAsPublished({ resolved: tarball, integrity: "sha512-a" }, undefined), false);
});

describe("a version", () => {
	it("is exact, also of a version not yet done", () => {
		assert.deepEqual(inexact({ knip: "6.56.0", typescript: "7.1.1-rc" }), []);
	});

	it("is no range, no tag and no address", () => {
		const wanted = { a: "^1.0.0", b: "latest", c: "1.x", d: "github:a/b" };
		assert.deepEqual(inexact(wanted), ["a@^1.0.0", "b@latest", "c@1.x", "d@github:a/b"]);
	});
});
