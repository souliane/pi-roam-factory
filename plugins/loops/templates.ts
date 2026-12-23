// Makes `templates.generated.ts` from `templates/*.md`. Run `npm run templates` after changing a text; a test compares the
// two.

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { textEntries } from "../shared/texts-module.ts";
import { LOOP_TEMPLATES } from "./contract.ts";

const HERE = fileURLToPath(new URL("./", import.meta.url));

/** The generated module's text. */
export async function templatesModule(): Promise<string> {
	const names = LOOP_TEMPLATES.map(({ template }) => template);
	return [
		"// Generated from templates/*.md by templates.ts (`npm run templates`). Don't edit.",
		"",
		"/** The instruction of each loop to start one's own from. */",
		"export const TEMPLATES: Readonly<Record<string, string>> = {",
		...(await textEntries(`${HERE}templates/`, names)),
		"};",
		"",
	].join("\n");
}

if (import.meta.main) await writeFile(`${HERE}templates.generated.ts`, await templatesModule());
