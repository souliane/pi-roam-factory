// Makes `instructions.generated.ts` from `instructions/*.md`: a plugin's facets are built from code alone, so the texts
// travel in one. Run `npm run instructions` after changing a text; a test compares the two.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { LOOPS } from "./contract.ts";
import { OWN_LOOP_TEMPLATES } from "./own-loops.ts";

const HERE = fileURLToPath(new URL("./", import.meta.url));

/** The generated module's text. */
export async function instructionsModule(): Promise<string> {
	return [
		"// Generated from instructions/*.md by instructions.ts (`npm run instructions`). Don't edit.",
		"",
		"/** The shipped instruction of each loop. */",
		"export const INSTRUCTIONS: Readonly<Record<string, string>> = {",
		...(await textsOf(LOOPS)),
		"};",
		"",
		"/** The instruction of each loop to start one's own from. */",
		"export const TEMPLATES: Readonly<Record<string, string>> = {",
		...(await textsOf(OWN_LOOP_TEMPLATES.map(({ template }) => template))),
		"};",
		"",
		"/** The instruction for the review of a change by somebody without write access; nobody edits it. */",
		`export const STRANGER_REVIEW = ${JSON.stringify(await textOf("stranger"))};`,
		"",
	].join("\n");
}

function textOf(name: string): Promise<string> {
	return readFile(`${HERE}instructions/${name}.md`, "utf8");
}

function textsOf(names: readonly string[]): Promise<string[]> {
	return Promise.all(
		names.map(async (name) => {
			const text = await textOf(name);
			// As Biome would write the key.
			const key = /^[a-z]+$/.test(name) ? name : JSON.stringify(name);
			return `\t${key}: ${JSON.stringify(text)},`;
		}),
	);
}

if (import.meta.main) await writeFile(`${HERE}instructions.generated.ts`, await instructionsModule());
