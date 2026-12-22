// What the speech service answers as a page gets it, and the words of a sample.
import assert from "node:assert/strict";
import { it } from "node:test";
import { mannerAsked, sampleText, voicesOf } from "../speech.ts";

const NAMED = [{ id: "a", name: "A" }];

it("takes the voices as the service lists them, and nothing else", () => {
	const engine = { id: "one", name: "One", voices: NAMED, languages: NAMED, streaming: true };
	assert.deepEqual(voicesOf({ engines: [engine], default: { voice: "one-A" } }), {
		voice: "one-A",
		engines: [{ name: "One", voices: NAMED, languages: NAMED }],
	});
	for (const answer of [
		null,
		"voices",
		{},
		{ engines: [engine] },
		{ engines: [{}], default: { voice: "one-A" } },
		{ engines: [{ ...engine, voices: [{ id: 1, name: "A" }] }], default: { voice: "one-A" } },
		{ engines: [null], default: { voice: "one-A" } },
	])
		assert.equal(voicesOf(answer), null, JSON.stringify(answer));
});

it("samples a language in its own words", () => {
	const day = new Date(2026, 11, 21, 12);
	assert.equal(sampleText("en", day), "English. Monday, December 21, 2026.");
	assert.equal(sampleText("fr", day), "français. lundi 21 décembre 2026.");
	assert.match(sampleText("ja", day), /^日本語\. 2026年12月21日/);
});

it("leaves to the service what nobody chose", () => {
	assert.deepEqual(mannerAsked({ voice: null, language: null, speed: 1 }), { speed: 1 });
	assert.deepEqual(mannerAsked({ voice: "a", language: "de", speed: 2 }), { voice: "a", language: "de", speed: 2 });
});
