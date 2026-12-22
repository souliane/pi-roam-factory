// The maps the coverage is read by: nothing stands at the start of a built line, and everything else stays.
import assert from "node:assert/strict";
import { it } from "node:test";
import { decode, encode } from "@jridgewell/sourcemap-codec";
import { withoutLineStarts } from "../bundles.ts";

it("a map says nothing at the start of a line, and the rest as before", () => {
	const middleOfAText = [0, 0, 90, 60] as [number, number, number, number];
	const otherFile = [12, 1, 4, 2] as [number, number, number, number];
	const later = [30, 1, 5, 0] as [number, number, number, number];
	const mappings = encode([[middleOfAText, otherFile], [], [later]]);
	assert.deepEqual(decode(withoutLineStarts(mappings)), [[otherFile], [], [later]]);
});
