// Turns texts into the code of a generated module: a plugin's facets are built from code alone, so the texts it ships
// travel in one.

import { readFile } from "node:fs/promises";

/** `text` as code, each of its lines on one of the module: git compares by lines, so changes clash only where texts do. */
export function textCode(text: string): string {
	const lines = text.split("\n").map((line) => `${JSON.stringify(line)},\n`);
	// Marked as pure, or a bundle that takes one text would carry them all.
	return `/* @__PURE__ */ [\n${lines.join("")}].join("\\n")`;
}

/** An entry for each of `names`: the text of `<folder><name>.md` under its name. */
export function textEntries(folder: string, names: readonly string[]): Promise<string[]> {
	return Promise.all(
		names.map(async (name) => {
			const text = await readFile(`${folder}${name}.md`, "utf8");
			// As Biome would write the key.
			const key = /^[a-z]+$/.test(name) ? name : JSON.stringify(name);
			return `\t${key}: ${textCode(text)},`;
		}),
	);
}
