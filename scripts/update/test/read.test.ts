// What `update.sh` reads of Pi's answers and of a copy of this repository.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { loaded, missing, sourceLines } from "../read.ts";

const REPOSITORY = "github.com/acme/shop";

const root = mkdtempSync(join(tmpdir(), "update-read-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** A copy of a repository with these manifests, a path each. */
function copy(name: string, manifests: Readonly<Record<string, string>>): string {
	const folder = join(root, name);
	for (const [path, text] of Object.entries({ "package.json": "{}", ...manifests })) {
		mkdirSync(dirname(join(folder, path)), { recursive: true });
		writeFileSync(join(folder, path), text);
	}
	return folder;
}

const named = (name: string) => JSON.stringify({ name });

describe("the source", () => {
	const row = {
		source: "git:GitHub.com/acme/shop",
		pinned: false,
		repository: "git-shop-1",
		running: { commit: "a".repeat(40) },
		state: { kind: "failed", why: "it\nbroke" },
		update: { result: { kind: "failed", why: "offline" } },
	};

	it("is said a line each, whatever the letters of its address", () => {
		assert.deepEqual(sourceLines([row], REPOSITORY), [
			"found",
			"follows",
			"a".repeat(40),
			"",
			"failed",
			"offline",
			"failed",
			"it broke",
			"git-shop-1",
			"git:GitHub.com/acme/shop",
		]);
	});

	it("says when Pi has none of it, and when it stays with a commit nobody looks past", () => {
		assert.deepEqual(sourceLines([], REPOSITORY), ["none"]);
		assert.deepEqual(sourceLines([{ ...row, source: "git:github.com/acme/shop-too" }], REPOSITORY), ["none"]);
		const pinned = { ...row, pinned: true, running: null, state: { kind: "ready" }, update: null };
		assert.deepEqual(sourceLines([pinned], REPOSITORY).slice(1, 8), ["stays", "", "", "", "", "ready", ""]);
	});
});

describe("the plugins of a copy", () => {
	const plugins = [
		{ name: "acme.till", state: "loaded" },
		{ name: "acme.shelf", state: "off" },
		{ name: "acme.scales", state: "loaded" },
		{ name: "acme.sign", state: "changed" },
		{ name: "other.bell", state: "loaded" },
	];
	const before = copy("before", {
		"plugins/till/plugin.json": named("acme.till"),
		"plugins/shelf/plugin.json": named("acme.shelf"),
		"plugins/scales/plugin.json": named("acme.scales"),
		"plugins/sign/plugin.json": named("acme.sign"),
		"node_modules/dep/plugin.json": named("other.bell"),
	});
	const were = loaded(plugins, before).join("\n");

	it("lists those of this repository that are loaded, with their folders", () => {
		assert.deepEqual(were.split("\n").toSorted(), [
			"acme.scales\tplugins/scales",
			"acme.sign\tplugins/sign",
			"acme.till\tplugins/till",
		]);
	});

	it("misses one that no longer loads, moved or unreadable, but not one the repository dropped", () => {
		const after = copy("after", {
			// Moved, and still there by its name.
			"plugins/counter/plugin.json": named("acme.till"),
			// There, but nobody can read it.
			"plugins/sign/plugin.json": "{",
		});
		const now = [{ name: "acme.till", state: "failed" }];
		assert.deepEqual(missing(now, after, were).toSorted(), ["acme.sign", "acme.till"]);
		assert.deepEqual(missing(plugins, after, were), []);
		assert.deepEqual(missing(now, after, ""), []);
	});
});
