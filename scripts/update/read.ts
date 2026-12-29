// What `update.sh` reads of Pi: the `--json` of `pi-roam`, the manifests of this repository's copy, and Pi's own store.
// Run by the Node that Pi Roam needs, also from a copy outside any package: it imports nothing but Node's own.

import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

type Source = {
	readonly source: string;
	readonly pinned: boolean;
	readonly repository: string;
	readonly running: { readonly commit?: string } | null;
	readonly state: { readonly kind: string; readonly why?: string };
	readonly update: {
		readonly result: { readonly kind: string; readonly why?: string; readonly to?: { readonly commit?: string } };
	} | null;
};
export type Plugin = { readonly name: string; readonly state: string };

/**
 * The source of `repository` among Pi's, a line each: `found`, whether it `follows` or `stays` (a commit or tag), the
 * commit that runs, the one an update would take, how Pi's look for it went and why, how it stands and why, its link's
 * name, and its name to Pi. Without the source: `none` alone.
 */
export function sourceLines(sources: readonly Source[], repository: string): readonly string[] {
	const row = sources.find((each) => each.source.toLowerCase() === `git:${repository}`);
	if (row === undefined) return ["none"];
	const look = row.update?.result;
	const said = [
		"found",
		row.pinned ? "stays" : "follows",
		row.running?.commit,
		look?.kind === "available" ? look.to?.commit : "",
		look?.kind,
		look?.why,
		row.state.kind,
		row.state.why,
		row.repository,
		row.source,
	];
	return said.map((line) => (line ?? "").replaceAll("\n", " "));
}

/** Each plugin of the copy in `root` that a manifest names, with its folder there. */
function manifests(root: string): ReadonlyMap<string, string> {
	const folders = new Map<string, string>();
	for (const file of globSync("**/plugin.json", { cwd: root, exclude: ["**/node_modules/**"] })) {
		// biome-ignore lint/plugin: a manifest nobody can read names no plugin; `missing` still finds its file
		try {
			const manifest: Plugin = JSON.parse(readFileSync(join(root, file), "utf8"));
			folders.set(manifest.name, dirname(file));
		} catch {
			// `missing` still finds its file.
		}
	}
	return folders;
}

function isLoaded(plugins: readonly Plugin[], name: string): boolean {
	return plugins.some((each) => each.name === name && (each.state === "loaded" || each.state === "changed"));
}

/** This repository's plugins that are loaded, each as `name⇥folder`. */
export function loaded(plugins: readonly Plugin[], root: string): readonly string[] {
	return [...manifests(root)]
		.filter(([name]) => isLoaded(plugins, name))
		.map(([name, folder]) => `${name}\t${folder}`);
}

/** Those of `before` (lines of `loaded`) that the copy in `root` still has, and that are not loaded now. */
export function missing(plugins: readonly Plugin[], root: string, before: string): readonly string[] {
	const named = manifests(root);
	return before
		.split("\n")
		.filter(Boolean)
		.map((line) => line.split("\t"))
		.filter(([name = "", folder = ""]) => named.has(name) || existsSync(join(root, folder, "plugin.json")))
		.map(([name = ""]) => name)
		.filter((name) => !isLoaded(plugins, name));
}

/** How many sessions have an agent at work, as Pi's store says it. */
function busy(store: string): number {
	const db = new DatabaseSync(store, { readOnly: true });
	db.exec("PRAGMA busy_timeout = 10000");
	const row = db
		.prepare(
			`SELECT count(DISTINCT a.session) AS busy FROM "pi.sessions.store:pi.sessions.agents" a
			JOIN "pi.things.store:pi.things.workspaces" w ON w.workspace = a.session
			WHERE a.busy > 0 AND w.archived = 0`,
		)
		.get();
	db.close();
	return Number(row?.busy);
}

/** The lines `update.sh` reads for `what`; `piped` reads what `pi-roam … --json` printed into it. */
function answer(what: string, args: readonly string[], piped: () => string): readonly string[] {
	const [first = "", second = ""] = args;
	if (what === "busy") return [String(busy(first))];
	if (what === "one-disk") return [String(statSync(first).dev === statSync(dirname(first)).dev)];
	const json = JSON.parse(piped());
	if (what === "paths") return [json.data, json.log];
	if (what === "source") return sourceLines(json.sources, first);
	if (what === "loaded") return loaded(json.plugins, first);
	// `missing`.
	return [missing(json.plugins, first, readFileSync(second, "utf8")).join(", ")];
}

if (import.meta.main) {
	const [what = "", ...args] = process.argv.slice(2);
	for (const line of answer(what, args, () => readFileSync(0, "utf8"))) console.log(line);
}
