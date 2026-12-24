// The scripts Pi Roam builds out of our plugins while the tests run: under which names they are kept, and how they lead
// back to the files they were built from.

import { readdirSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decode, encode } from "@jridgewell/sourcemap-codec";
import { ROOT } from "./repository.ts";

/** A run that is counted: the repository it is about, and the folder it counts into. */
export type Run = { readonly root: string; readonly folder: string };

/** The run of everything (`coverage.ts`). */
export const WHOLE: Run = { root: ROOT, folder: join(ROOT, "coverage") };

/** Where a run keeps the built scripts, in the folder it counts into. */
export function bundlesIn(folder: string): string {
	return join(folder, "bundles");
}

/** The plugins of a repository, each by its folder's name: Pi Roam calls it so. */
export function pluginsOf(root: string): readonly string[] {
	return readdirSync(join(root, "plugins"));
}

const OURS = pluginsOf(ROOT);

const MAP = /\/\/# sourceMappingURL=data:application\/json;base64,(\S+)/;

type SourceMap = { readonly sources: readonly string[]; readonly mappings: string };

/**
 * The file to keep a script under: `/chord-plugins/inbox/server.ts?<digest>`, or `/chord-plugins/<copy>/plugins/inbox/…` where
 * the whole repository was installed. `null`: it isn't ours.
 */
export function bundleFile(name: string, ours: readonly string[] = OURS): string | null {
	const [, plugin = "", facet, digest] =
		/\/chord-plugins\/(?:[^/]+\/plugins\/)?([^/]+)\/([^/?]+)\?(\w+)$/.exec(name) ?? [];
	return ours.includes(plugin) ? `${plugin}~${facet}~${digest}.js` : null;
}

/** Pi Roam's maps name the sources from the plugin's folder and leave their text out; the report needs both. */
export async function completeTheMaps(bundles: string, plugins: string): Promise<void> {
	for (const name of await readdir(bundles)) {
		const file = join(bundles, name);
		const script = await readFile(file, "utf8");
		const found = MAP.exec(script)?.[1];
		if (found === undefined) throw new Error(`${name} doesn't say what it was built from.`);
		const map: SourceMap = JSON.parse(Buffer.from(found, "base64").toString("utf8"));
		await writeFile(
			file,
			script.replace(MAP, () => comment(completed(map, join(plugins, name.split("~")[0] ?? "")))),
		);
	}
}

function completed(map: SourceMap, folder: string): SourceMap {
	return {
		...map,
		sources: map.sources.map((source) => join(folder, source)),
		mappings: withoutLineStarts(map.mappings),
	};
}

/**
 * A built line holds many files. The report takes what its very start says for everything on it that stands higher up in
 * its own file, and would count other files' branches there. With nothing said at the start, each counts for its own.
 */
export function withoutLineStarts(mappings: string): string {
	return encode(decode(mappings).map((line) => line.filter(([column]) => column > 0)));
}

function comment(map: SourceMap): string {
	return `//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString("base64")}`;
}
