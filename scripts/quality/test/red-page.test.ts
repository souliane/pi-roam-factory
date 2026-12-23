// Every page test loads what makes a wrong one end soon (`plugins/shared/test/red-page.ts`): by its kit or itself.
import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { namedIn } from "../imports.ts";
import { ROOT } from "../repository.ts";

const GUARD = "plugins/shared/test/red-page.ts";

/** Whether `file` imports the guard, itself or through what it imports. */
function loadsGuard(file: string): boolean {
	const reached = new Set([file]);
	for (const each of reached)
		if (existsSync(join(ROOT, each)))
			for (const next of namedIn(each, readFileSync(join(ROOT, each), "utf8"))) reached.add(next);
	return reached.has(GUARD);
}

it("each page test ends soon when it is wrong", () => {
	const tests = globSync("plugins/*/test/**/*.test.tsx", { cwd: ROOT });
	assert.ok(tests.length > 20);
	assert.deepEqual(
		tests.filter((file) => !loadsGuard(file)),
		[],
		`They don't load ${GUARD}.`,
	);
});
