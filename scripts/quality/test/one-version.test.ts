// One version for all plugins, since they are installed together.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { otherVersions } from "../one-version.ts";

it("names whatever says another version", () =>
	assert.deepEqual(
		otherVersions("0.0.3", [
			{ name: "plugins/a/package.json", version: "0.0.3" },
			{ name: "plugins/a/plugin.json", version: "0.0.2" },
			{ name: "plugins/b/plugin.json", version: undefined },
		]),
		[
			"plugins/a/plugin.json says 0.0.2, and package.json 0.0.3.",
			"plugins/b/plugin.json says no version, and package.json 0.0.3.",
		],
	));

it("finds no other version in this repository", () => {
	const file = fileURLToPath(new URL("../one-version.ts", import.meta.url));
	const { status, stdout, stderr } = spawnSync("node", [file], { encoding: "utf8" });
	assert.equal(stderr, "Found 0 errors.\n");
	assert.equal(status, 0);
	assert.match(stdout.trim(), /^Version \d+\.\d+\.\d+, in \d\d more places\.$/);
});
