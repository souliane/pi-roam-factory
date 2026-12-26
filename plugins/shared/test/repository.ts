// This repository's plugins where a test's server can build them. A plugin that imports from its neighbours needs the
// folder of them all as its root, and Pi Roam takes nothing from a `node_modules` inside a root, where the repository has
// Pi Roam itself. So the server gets a copy without it.

import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import "./on-disk.ts";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Copies the plugins into `folder`, but for the files `leaves` names (`factory/server.ts`), and answers `folder`. Those
 * of `without` are no plugins there: only their files are, for the ones that import from them.
 */
export function copyPlugins(folder: string, leaves: readonly string[] = [], without: readonly string[] = []): string {
	mkdirSync(folder, { recursive: true });
	const left = new Set(leaves.map((file) => join(PLUGINS, file)));
	cpSync(PLUGINS, join(folder, "plugins"), {
		recursive: true,
		filter: (path) => !(left.has(path) || /\/(node_modules|test)$/.test(path)),
	});
	const plugins = ["plugins/*", ...["shared", ...without].map((name) => `!plugins/${name}`)];
	writeFileSync(join(folder, "package.json"), JSON.stringify({ type: "module", chord: { plugins } }));
	return folder;
}

const folder = mkdtempSync(join(tmpdir(), "plugins-"));
process.once("exit", () => rmSync(folder, { recursive: true, force: true }));

/** The folder to give a test's server: every plugin of this repository. */
export const REPOSITORY = copyPlugins(folder);
