// What a commit must say, and what a change that weakens a check has to explain.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changedFiles, subjectFault, withoutReason } from "../commit.ts";

const SILENCED = `diff --git a/plugins/x/a.ts b/plugins/x/a.ts
index 1..2 100644
--- a/plugins/x/a.ts
+++ b/plugins/x/a.ts
@@ -3,0 +4 @@ function a() {
+// @ts-ignore
`;
const LOWERED = `diff --git a/biome.jsonc b/biome.jsonc
index 1..2 100644
--- a/biome.jsonc
+++ b/biome.jsonc
@@ -9 +9 @@
-"maxLines": 500
+"maxLines": 900
`;
const DELETED = `diff --git a/plugins/x/test/a.test.ts b/plugins/x/test/a.test.ts
deleted file mode 100644
index 1..0
--- a/plugins/x/test/a.test.ts
+++ /dev/null
@@ -1 +0,0 @@
-it("adds up", () => {});
`;
const MOVED = `diff --git a/plugins/x/test/a.test.ts b/plugins/x/old/a.ts
similarity index 100%
rename from plugins/x/test/a.test.ts
rename to plugins/x/old/a.ts
`;

describe("the subject of a commit", () => {
	for (const subject of [
		"fix: say why",
		"feat(engine)!: a new table",
		"Merge main into gift-cards",
		'Revert "fix: say why"',
	])
		it(`may be "${subject}"`, () => assert.equal(subjectFault(`${subject}\n\nMore.`), null));

	for (const subject of ["Engine: say why", "fix:say why", "fix: ", `fix: ${"a".repeat(101)}`, ""])
		it(`may not be "${subject.slice(0, 20)}"`, () =>
			assert.match(subjectFault(subject) ?? "", /Conventional Commit/));
});

describe("a change that weakens a check", () => {
	for (const [what, diff, file, sentence] of [
		["silences one", SILENCED, "plugins/x/a.ts", "It silences a check at plugins/x/a.ts:4: // @ts-ignore"],
		["lowers a limit", LOWERED, "biome.jsonc", "It changes the settings of the checks in biome.jsonc."],
		["deletes tests", DELETED, "plugins/x/test/a.test.ts", "It deletes the tests in plugins/x/test/a.test.ts."],
		[
			"moves tests away",
			MOVED,
			"plugins/x/old/a.ts",
			"It moves the tests in plugins/x/test/a.test.ts to plugins/x/old/a.ts, where they may not run.",
		],
	] as const) {
		it(`is told when it ${what}`, () => {
			assert.deepEqual(withoutReason(changedFiles(diff), "fix: a"), [sentence]);
		});

		it(`passes when it ${what} and says why`, () => {
			const message = `fix: a\n\nWeakens: ${file}: the platform changed under it`;
			assert.deepEqual(withoutReason(changedFiles(diff), message), []);
		});
	}

	it("needs more than a word as the reason, and the right file", () => {
		for (const line of ["Weakens: plugins/x/a.ts: because", "Weakens: plugins/x/b.ts: the platform changed"])
			assert.equal(withoutReason(changedFiles(SILENCED), `fix: a\n\n${line}`).length, 1);
	});

	it("may give the reason in place", () => {
		const reasoned = SILENCED.replace("@ts-ignore", "biome-ignore lint/a11y/noAutofocus: the only field there is");
		assert.deepEqual(withoutReason(changedFiles(reasoned), "fix: a"), []);
	});

	it("is told for each of many files", () => {
		const many = Array.from({ length: 60 }, (_, at) => SILENCED.replaceAll("a.ts", `a${at}.ts`)).join("");
		assert.equal(withoutReason(changedFiles(many), "fix: a").length, 60);
	});
});
