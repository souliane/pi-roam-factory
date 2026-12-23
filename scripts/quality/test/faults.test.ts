// How many faults a check found, and what the gate lets through.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { faultsIn, refusal } from "../faults.ts";

describe("the faults a check found", () => {
	for (const [program, said, faults] of [
		["tsc", "a.ts(1,2): error TS2322: no.\nb.ts(3,4): error TS7006: no.\n", 2],
		["node", "TypeScript doesn't look at a.tsx: is there one?\nTypeScript doesn't look at b.tsx: is there one?\n", 2],
		["biome", "Checked 9 files in 1s.\nFound 1 error.\nFound 12 warnings.\n", 13],
		["node", "a.ts: no.\nFound 13 errors.\n", 13],
		["knip", "Unused files (2)\na.ts\nb.ts\nUnused exports (3)\nc  d.ts:1:2\n", 5],
		["depcruise", "x 2 dependency violations (1 errors, 1 warnings). 9 modules cruised.\n", 1],
		["jscpd", "ERROR: jscpd found too many duplicates (3%) over threshold (1.5%)\n", 1],
	] as const)
		it(`of ${program} are ${faults}`, () => assert.equal(faultsIn(program, said), faults));

	it("are never none when it failed, whatever it said", () => {
		for (const program of ["tsc", "node", "knip", "depcruise", "pi-roam"])
			assert.equal(faultsIn(program, "Segmentation fault"), 1);
	});
});

describe("the gate", () => {
	it("lets green in, and holds back a single fault", () => {
		assert.deepEqual(refusal({ lint: 0, types: 0 }), []);
		assert.deepEqual(refusal({ lint: 1, types: 0 }), ["lint: 1 found"]);
	});
});
