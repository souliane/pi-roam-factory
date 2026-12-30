// `npm run mutation` ends with the long tests of the update script, which no run of a pull request takes.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const { scripts } = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8"));

/** Runs the script `mutation` with a stand-in for each of its two parts, which ends with the code given. */
function mutation(first: number, second: number) {
	const standIns = `stryker() { return ${first}; }; npm() { echo "npm $*"; return ${second}; }\n`;
	return spawnSync("sh", ["-c", `${standIns}${scripts.mutation}`], { encoding: "utf8" });
}

describe("the run each week", () => {
	it("takes the long tests also after a red first part, and is red where either part is", () => {
		for (const [first, second] of [
			[0, 0],
			[1, 0],
			[0, 1],
			[1, 1],
		] as const) {
			const { status, stdout } = mutation(first, second);
			assert.equal(stdout, "npm run test:update\n", `after ${first}`);
			assert.equal(status === 0, first === 0 && second === 0, `${first} and ${second}`);
		}
	});
});
