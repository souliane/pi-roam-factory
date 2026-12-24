// Which changed lines no test runs, and which packages are too new.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addedLines, functionsIn, linesNotRun } from "../changed-lines.ts";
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
		const lcov = "SF:plugins/x/b.ts\nDA:4,0\nend_of_record\nSF:plugins/x/a.ts\nDA:4,1\nDA:5,0\nDA:9,0\nDA:11,0\n";
		assert.deepEqual(linesNotRun(lcov, addedLines(DIFF)), ["plugins/x/a.ts:5", "plugins/x/a.ts:11"]);
	});
});

describe("the functions", () => {
	it("count once where a file ran by itself and in a built facet, and as run if either did", () => {
		const lcov =
			"SF:a.ts\nFN:3,open\nFN:9,close\nFN:3,t\nFN:9,n\nFNDA:2,open\nFNDA:0,close\nFNDA:0,t\nFNDA:0,n\nend_of_record\n";
		assert.deepEqual(functionsIn(`${lcov}SF:b.ts\nFN:9,b\nFNDA:1,b\n`), { all: 3, notRun: ["a.ts:9"] });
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
