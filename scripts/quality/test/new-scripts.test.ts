// A new script needs no reason, also beside a new version. Everything else in a package.json does.
import assert from "node:assert/strict";
import { it } from "node:test";
import { changedFiles, withoutReason } from "../commit.ts";
import { besidesNewScripts, onlyNewScripts } from "../new-scripts.ts";

const BEFORE = '{ "name": "shop", "scripts": { "test": "node --test", "lint": "biome check" } }';
const withScripts = (scripts: string) => `{ "name": "shop", "scripts": { ${scripts} } }`;
const OLD = '"test": "node --test", "lint": "biome check"';

for (const [what, after, isHarmless] of [
	["a new script", withScripts(`${OLD}, "shapes": "node test/shapes.ts"`), true],
	[
		"a new script and a new version",
		`{ "name": "shop", "version": "0.0.2", "scripts": { ${OLD}, "shapes": "a" } }`,
		true,
	],
	[
		"a new version and a changed script",
		'{ "name": "shop", "version": "0.0.2", "scripts": { "test": "true" } }',
		false,
	],
	["a second test that replaces the first", withScripts(`${OLD}, "test": "true"`), false],
	["a new script beside a changed one", withScripts('"test": "true", "lint": "biome check", "shapes": "a"'), false],
	["a new script in place of an old one", withScripts('"test": "node --test", "shapes": "a"'), false],
	["one that npm runs before the tests", withScripts(`${OLD}, "pretest": "rm -r test"`), false],
	["one that npm runs at every install", withScripts(`${OLD}, "prepare": "a"`), false],
	["settings of a test runner", `{ "name": "shop", "jest": {}, "scripts": { ${OLD}, "shapes": "a" } }`, false],
	["nothing", BEFORE, false],
] as const)
	it(`${what} ${isHarmless ? "is" : "is not"} only a new script`, () =>
		assert.equal(onlyNewScripts(BEFORE, after), isHarmless));

it("takes the first script of a package for a new one", () =>
	assert.equal(onlyNewScripts('{ "name": "shop" }', '{ "name": "shop", "scripts": { "shapes": "a" } }'), true));

it("leaves a change with only a new script unasked, and asks about any other of the same kind", () => {
	const [file] = changedFiles(`diff --git a/plugins/x/package.json b/plugins/x/package.json
index 1..2 100644
--- a/plugins/x/package.json
+++ b/plugins/x/package.json
@@ -3,0 +4 @@
+		"shapes": "node test/shapes.ts"
`);
	assert.ok(file);
	const judged = (after: string) =>
		withoutReason(besidesNewScripts([file], { before: () => BEFORE, after: () => after }), "fix: a");
	assert.deepEqual(judged(withScripts(`${OLD}, "shapes": "node test/shapes.ts"`)), []);
	assert.deepEqual(judged(withScripts(`${OLD}, "test": "true"`)), [
		"It changes the settings of the checks in plugins/x/package.json.",
	]);
});
