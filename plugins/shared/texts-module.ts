// Turns Markdown files into the entries of a generated module: a plugin's facets are built from code alone, so the texts
// it ships travel in one.

import { readFile } from "node:fs/promises";

/** An entry for each of `names`: the text of `<folder><name>.md` under its name. */
export function textEntries(folder: string, names: readonly string[]): Promise<string[]> {
	return Promise.all(
		names.map(async (name) => {
			const text = await readFile(`${folder}${name}.md`, "utf8");
			// As Biome would write the key.
			const key = /^[a-z]+$/.test(name) ? name : JSON.stringify(name);
			return `\t${key}: ${JSON.stringify(text)},`;
		}),
	);
}
