// The list of known faults only gets shorter.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { counted, differences, type Found, longer } from "../known.ts";

const fault = (file: string, line: number): Found => ({ file, line, rule: "lint/a", says: "No." });
const LIST = { "a.ts": { "lint/a": 2 } };

describe("the list of known faults", () => {
	it("is content with what it names", () =>
		assert.deepEqual(differences([fault("a.ts", 1), fault("a.ts", 9)], LIST), []));

	it("doesn't take one more in the same file, nor one in another", () => {
		const found = [fault("a.ts", 1), fault("a.ts", 5), fault("a.ts", 9), fault("b.ts", 3)];
		assert.deepEqual(differences(found, LIST), [
			"a.ts:1 lint/a: No.",
			"a.ts:5 lint/a: No.",
			"a.ts:9 lint/a: No.",
			"b.ts:3 lint/a: No.",
		]);
	});

	it("must lose what is repaired", () => {
		assert.deepEqual(differences([fault("a.ts", 1)], LIST), ["a.ts lint/a: 1 left, 2 in the list"]);
		assert.deepEqual(differences([], LIST), ["a.ts lint/a: 0 left, 2 in the list"]);
	});

	it("may move with a file and shrink, but never grow", () => {
		assert.deepEqual(longer(LIST, { "b.ts": { "lint/a": 2 } }), []);
		assert.deepEqual(longer(LIST, { "a.ts": { "lint/a": 1 } }), []);
		assert.deepEqual(longer(LIST, { ...LIST, "b.ts": { "lint/b": 1 } }), [
			"The list of known faults got longer: 2 before, 3 now. Repair the new ones.",
		]);
	});

	it("is written in order", () =>
		assert.equal(
			JSON.stringify(counted([fault("b.ts", 1), fault("a.ts", 2), fault("a.ts", 1)])),
			'{"a.ts":{"lint/a":2},"b.ts":{"lint/a":1}}',
		));
});
