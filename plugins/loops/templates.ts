// Makes `templates.generated.ts` from `templates/*.md`. Run `npm run templates` after changing a text; a test compares the
// two. A file's first line is a mark that no agent or person is shown: the text's number, and whether it does more by
// itself than the one before. Each one before it is kept in `templates/former/`, so that a loop with it is known.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { textCode } from "../shared/texts-module.ts";
import { LOOP_TEMPLATES } from "./contract.ts";

const HERE = fileURLToPath(new URL("./", import.meta.url));

const MARK = /^<!-- Text (\d+).*-->\n+/;

/** A template's text, and what it said before, the oldest first: as many as its mark counts. */
async function textsOf(name: string) {
	const read = (file: string) => readFile(`${HERE}templates/${file}.md`, "utf8");
	const today = await read(name);
	const count = Number(MARK.exec(today)?.[1] ?? 1) - 1;
	const files = await Promise.all(Array.from({ length: count }, (_, at) => read(`former/${name}.${at + 1}`)));
	const former = files.map((file, at) => ({
		text: file.replace(MARK, ""),
		// Whether a text does more than the one before stands in its own mark.
		more: /^<!--.*: yes -->/.test(files[at + 1] ?? today),
	}));
	return { name, text: today.replace(MARK, ""), former };
}

/** The generated module's text. */
export async function templatesModule(): Promise<string> {
	const read = await Promise.all(LOOP_TEMPLATES.map(({ template }) => textsOf(template)));
	const byName = (code: (each: (typeof read)[number]) => string) =>
		`{${read.map((each) => `\n${JSON.stringify(each.name)}: ${code(each)},`).join("")}\n}`;
	const formerCode = ({ text, more }: { text: string; more: boolean }) =>
		`{ text: ${textCode(text)}, more: ${more} },`;
	return [
		"// Generated from templates/*.md by templates.ts (`npm run templates`). Don't edit.",
		"",
		"/** The instruction of each loop to start one's own from. */",
		`export const TEMPLATES: Readonly<Record<string, string>> = ${byName(({ text }) => textCode(text))};`,
		"",
		"/** What each one said before, the oldest first; `more`: the text after it does more by itself. */",
		"export const FORMER: Readonly<Record<string, readonly { readonly text: string; readonly more: boolean }[]>> =",
		`${byName(({ former }) => `[${former.map(formerCode).join("")}]`)};`,
		"",
	].join("\n");
}

if (import.meta.main) await writeFile(`${HERE}templates.generated.ts`, await templatesModule());
