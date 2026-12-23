// A stored shape that changes without a new version would leave a running Pi unable to open what it keeps of its people's phones.
import assert from "node:assert/strict";
import { it } from "node:test";
import { changed, recorded, shapes } from "./stored-shapes.ts";

it("changes no stored shape without a new version", () => {
	assert.deepEqual(changed(recorded(), shapes()), [], "give it a new version, with a way from the old one");
});

it("has every stored shape on record (else: npm run shapes)", () => {
	const known = recorded();
	assert.deepEqual(
		Object.keys(shapes()).filter((key) => !(key in known)),
		[],
	);
});
