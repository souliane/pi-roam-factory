// Makes `instructions.generated.ts` from `instructions/*.md`. Run `npm run instructions` after changing a text; a test
// compares the two.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { textEntries } from "../shared/texts-module.ts";
import { LOOPS } from "./contract.ts";

const HERE = fileURLToPath(new URL("./", import.meta.url));

/** The generated module's text. */
export async function instructionsModule(): Promise<string> {
	return [
		"// Generated from instructions/*.md by instructions.ts (`npm run instructions`). Don't edit.",
		"",
		"/** The shipped instruction of each loop and of the second look. */",
		"export const INSTRUCTIONS: Readonly<Record<string, string>> = {",
		...(await textEntries(`${HERE}instructions/`, [...LOOPS, "second"])),
		"};",
		"",
		"/** The instruction for the review of a change by somebody without write access; nobody edits it. */",
		`export const STRANGER_REVIEW = ${JSON.stringify(await textOf("stranger"))};`,
		"",
		"/** What a chat in the factory's project is told; nobody edits it. */",
		`export const CHATS = ${JSON.stringify(await textOf("chats"))};`,
		"",
		'/** What a factory\'s loop "Look back" is told when it is made. */',
		`export const LOOK_BACK = ${JSON.stringify((await textOf("look-back")).trim())};`,
		"",
	].join("\n");
}

function textOf(name: string): Promise<string> {
	return readFile(`${HERE}instructions/${name}.md`, "utf8");
}

if (import.meta.main) await writeFile(`${HERE}instructions.generated.ts`, await instructionsModule());
