// One Node version, whoever names it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { disagreements } from "../node-version.ts";

const engines = (node: string) => JSON.stringify({ engines: { node } });

const COMMAND = fileURLToPath(new URL("../node-version.ts", import.meta.url));

describe("the Node version", () => {
	it("is one in this repository, whose packages, texts and workflows are all read", () => {
		const { status, stdout, stderr } = spawnSync("node", [COMMAND], { encoding: "utf8" });
		assert.equal(stderr, "Found 0 errors.\n");
		assert.equal(status, 0);
		const read = stdout.trim().split(" ");
		for (const name of [
			"package.json",
			"plugins/inbox/package.json",
			"AGENTS.md",
			"CONTRIBUTING.md",
			".github/workflows/test.yml",
		])
			assert.ok(read.includes(name), `${name} is not read`);
	});

	it("is content when all agree, and with a text that names none", () => {
		const texts = [
			{ name: "package.json", text: engines(">=26.15.1") },
			{ name: "CONTRIBUTING.md", text: "You need Node 26.15.1 or newer. Node writes a cache." },
			{ name: ".github/workflows/test.yml", text: "with:\n  node-version-file: .node-version\n" },
		];
		assert.deepEqual(disagreements("26.15.1", ">=26.15.1", texts), []);
	});

	it("names each place that says something else", () => {
		const texts = [
			{ name: "package.json", text: engines(">=26.9.0") },
			{ name: "docs/install.md", text: "Node 26.15.1, not Node 24.1.0." },
			{ name: ".github/workflows/test.yml", text: "with:\n  node-version: 26\n" },
		];
		assert.deepEqual(disagreements("26.15.1", ">=26.15.1", texts), [
			"package.json asks for >=26.9.0, not >=26.15.1.",
			"docs/install.md says Node 24.1.0, not 26.15.1.",
			".github/workflows/test.yml names a version itself: use node-version-file.",
		]);
	});

	it("has to be exact, since 26 is whichever one a machine has, and new enough for Pi Roam", () => {
		assert.deepEqual(disagreements("26", ">=26.15.1", []), [
			'.node-version has to name one exact version, not "26".',
		]);
		assert.deepEqual(disagreements("26.9.0", ">=26.15.1", []), [
			".node-version is 26.9.0, but Pi Roam needs >=26.15.1.",
		]);
	});
});
