// How a test run is counted, for the run of everything (`coverage.ts`) and for the files one names (`coverage-some.ts`):
// both count in the same way, and so come to the same answer.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bundleFile, bundlesIn, completeTheMaps, pluginsOf, type Run } from "./bundles.ts";

const C8 = createRequire(import.meta.url).resolve("c8/bin/c8.js");

type Script = { readonly url: string };
type Raw = { readonly result: readonly Script[] };

/** What the tests of a run get in their environment, so that what they run is counted. */
export function counting(run: Run): Readonly<Record<string, string>> {
	return {
		NODE_V8_COVERAGE: join(run.folder, "raw"),
		NODE_OPTIONS: `--import=${new URL("./keep-bundles.ts", import.meta.url).href}`,
		COVERAGE_RUN: JSON.stringify(run),
	};
}

/** Leads what was counted back to the sources, and gives the addresses of the scripts of ours that ran. */
export async function toSources(run: Run): Promise<ReadonlySet<string>> {
	const ran = await keepOnlyOurs(run);
	await completeTheMaps(bundlesIn(run.folder), join(run.root, "plugins"));
	return ran;
}

/** What `node` gets to write the report of a run, by the `.c8rc.json` of the folder it starts in. */
export function c8Report({ folder }: Run): readonly string[] {
	return [C8, "report", `--temp-directory=${join(folder, "raw")}`, `--reports-dir=${folder}`];
}

/** Points each script that ran from memory to its kept file, and drops what isn't ours. */
async function keepOnlyOurs(run: Run): Promise<ReadonlySet<string>> {
	const raw = join(run.folder, "raw");
	const plugins = pluginsOf(run.root);
	const atItsFile = (script: Script): Script => {
		const kept = bundleFile(decodeURIComponent(script.url), plugins);
		return kept === null ? script : { ...script, url: pathToFileURL(join(bundlesIn(run.folder), kept)).href };
	};
	const ran = new Set<string>();
	for (const name of await readdir(raw)) {
		const file = join(raw, name);
		const counted: Raw = JSON.parse(await readFile(file, "utf8"));
		const result = counted.result.map(atItsFile).filter(({ url }) => isOurs(url, run));
		for (const { url } of result) ran.add(url);
		await writeFile(file, JSON.stringify({ ...counted, result }));
	}
	return ran;
}

function isOurs(url: string, { root, folder }: Run): boolean {
	if (!url.startsWith("file:")) return false;
	const file = fileURLToPath(url);
	if (file.startsWith(`${bundlesIn(folder)}${sep}`)) return true;
	const path = relative(root, file);
	return /^(plugins|scripts)\//.test(path) && !path.includes("node_modules");
}
