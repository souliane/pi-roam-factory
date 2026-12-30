// What the pages of the loops and of the factory share is written once, in `shared/page.module.css`. A class of the same
// name in a sheet drawn beside it would be a second home for it, and in the factory's `pages.ts` it would hide the
// shared one.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

/** The classes the selectors of a sheet name. */
function classesOf(sheet: string): readonly string[] {
	const css = readFileSync(new URL(`../../${sheet}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const selectors = [...css.matchAll(/([^{};]+)\{/g)].map(([, selector = ""]) => selector);
	return [...selectors.join().matchAll(/\.([a-z][\w-]*)/gi)].map(([, name = ""]) => name);
}

it("draws no class of the shared sheet a second time", () => {
	const shared = new Set(classesOf("shared/page.module.css"));
	assert.ok(shared.has("page") && shared.has("choices"), "also those inside a rule for a phone are read");
	const beside = [
		"factory/pages.module.css",
		"factory/code.module.css",
		"loops/loops.module.css",
		"status/status.module.css",
	];
	const twice = beside.flatMap((sheet) =>
		classesOf(sheet)
			.filter((name) => shared.has(name))
			.map((name) => `${sheet}: .${name}`),
	);
	assert.deepEqual(twice, []);
});
