// What nobody sees is known in two places, since the Inbox can come without Factory: what the engine takes for unseen in a
// text, a question's card offers no one to copy.
import assert from "node:assert/strict";
import { it } from "node:test";
import { isAsSeen } from "../../inbox/links.ts";
import { holdsUnseen } from "../engine/marks.ts";

it("is unseen in the Inbox as in the engine, character by character", () => {
	const differ: string[] = [];
	for (let code = 0; code <= 0x10_ff_ff; code++) {
		const text = `a${String.fromCodePoint(code)}b`;
		if (holdsUnseen(text) === isAsSeen(text)) differ.push(code.toString(16));
	}
	// A text the engine reads has lines and tabs; one to copy has none, since a terminal acts on them.
	assert.deepEqual(differ, ["9", "a", "d", "2028", "2029"]);
});

it("is seen in both with an emoji it belongs to, and with nothing else", () => {
	for (const text of ["\u{1F469}\u200D\u{1F4BB}", "\u2764\uFE0F", "1\uFE0F\u20E3", "\u{1F44D}\u{1F3FD}"])
		assert.deepEqual([holdsUnseen(text), isAsSeen(text)], [false, true], text);
	for (const text of ["a\uFE0F", "\u{1F469}\u200D", "\u2764\uFE0F\uFE0E"])
		assert.deepEqual([holdsUnseen(text), isAsSeen(text)], [true, false], text);
});
