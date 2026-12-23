// The version stands in the package.json at the top; every plugin says the same one, since they are installed together.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pluginFolders, ROOT } from "./repository.ts";

export type Named = { readonly name: string; readonly version: string | undefined };

/** One sentence for each that says another version. */
export function otherVersions(version: string, all: readonly Named[]): readonly string[] {
	return all
		.filter((each) => each.version !== version)
		.map((each) => `${each.name} says ${each.version ?? "no version"}, and package.json ${version}.`);
}

/** The version in a file, and in the lock file those of our own packages. */
async function versionsIn(name: string): Promise<readonly Named[]> {
	const file: LockFile & { readonly version?: string } = JSON.parse(await readFile(join(ROOT, name), "utf8"));
	const ours = Object.entries(file.packages ?? {}).filter(
		([folder]) => folder === "" || /^plugins\/[^/]+$/.test(folder),
	);
	return [
		{ name, version: file.version },
		...ours.map(([at, { version }]) => ({ name: `${name} (${at || "top"})`, version })),
	];
}

type LockFile = { readonly packages?: Readonly<Record<string, { readonly version?: string }>> };

if (import.meta.main) {
	const plugins = (await pluginFolders()).flatMap((folder) => [`${folder}/package.json`, `${folder}/plugin.json`]);
	const [top, ...others] = (
		await Promise.all(["package.json", "package-lock.json", ...plugins].map(versionsIn))
	).flat();
	const faults = otherVersions(top?.version ?? "none", others);
	for (const fault of faults) console.error(fault);
	console.error(`Found ${faults.length} errors.`);
	console.log(`Version ${top?.version}, in ${others.length} more places.`);
	process.exitCode = faults.length > 0 ? 1 : 0;
}
