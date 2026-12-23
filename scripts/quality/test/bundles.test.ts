// The built scripts of ours and the maps the coverage is read by.
import assert from "node:assert/strict";
import { it } from "node:test";
import { decode, encode } from "@jridgewell/sourcemap-codec";
import { bundleFile, withoutLineStarts } from "../bundles.ts";

it("a map says nothing at the start of a line, and the rest as before", () => {
	const middleOfAText = [0, 0, 90, 60] as [number, number, number, number];
	const otherFile = [12, 1, 4, 2] as [number, number, number, number];
	const later = [30, 1, 5, 0] as [number, number, number, number];
	const mappings = encode([[middleOfAText, otherFile], [], [later]]);
	assert.deepEqual(decode(withoutLineStarts(mappings)), [[otherFile], [], [later]]);
});

it("a built script of ours is known by its plugin, installed alone or with the whole repository", () => {
	assert.equal(bundleFile("/chord-plugins/inbox/server.ts?1ae17e"), "inbox~server.ts~1ae17e.js");
	assert.equal(
		bundleFile("/chord-plugins/plugins-8fyvb8/plugins/inbox/server.ts?1ae17e"),
		"inbox~server.ts~1ae17e.js",
	);
	assert.equal(bundleFile("/chord-plugins/acme/server.ts?1ae17e"), null);
	assert.equal(bundleFile("/srv/plugins/inbox/server.ts"), null);
});
