// Where this repository is, and what lies in it.

import { glob } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** The folder of each plugin, from the root. */
export async function pluginFolders(): Promise<readonly string[]> {
	const folders: string[] = [];
	for await (const file of glob("plugins/*/plugin.json", { cwd: ROOT })) folders.push(dirname(file));
	if (folders.length === 0) throw new Error(`There is no plugin in ${ROOT}.`);
	return folders;
}

/** The package.json of the repository and of each plugin, from the root. */
export async function packageFiles(): Promise<readonly string[]> {
	return ["package.json", ...(await pluginFolders()).map((folder) => `${folder}/package.json`)];
}
