// Makes `engine/page-script.generated.ts`: the script a reviewer runs in each page it looks at, axe-core as npm brought it
// (`package-lock.json` holds its version and its checksum) with the factory's own look behind it (`engine/in-page.ts`).
// Run `npm run page-script` after a change; a test compares the two.

import { readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

const MODULE = new URL("./engine/page-script.generated.ts", import.meta.url);

/** axe-core's own file, unchanged, with the notice of its licence at its head. */
export function axeText(): Promise<string> {
	return readFile(fileURLToPath(import.meta.resolve("axe-core/axe.min.js")), "utf8");
}

/** The generated module's text. */
export async function pageScriptModule(): Promise<string> {
	const ours = stripTypeScriptTypes(
		await readFile(new URL("./engine/in-page.ts", import.meta.url), "utf8"),
	).replaceAll(/^export /gm, "");
	// A page may load modules in a way of its own, or have an axe already: neither is touched.
	const script = [
		"(() => {",
		"const itsOwn = window.axe;",
		"((module, exports, define) => {",
		await axeText(),
		"})();",
		"const { axe } = window;",
		"window.axe = itsOwn;",
		ours,
		"return lookedThrough(axe);",
		"})()",
	].join("\n");
	// Biome would take a `$` with a brace for a template that lost its marks.
	return [
		"// Generated from axe-core and engine/in-page.ts by page-script.ts (`npm run page-script`). Don't edit.",
		"// axe-core is Copyright (c) Deque Systems, Inc., under the Mozilla Public License 2.0: engine/axe-core.LICENSE.txt.",
		"",
		"/** A script whose value, in a page, is a promise of what is wrong with it, as JSON (`Looked`). */",
		`export const PAGE_SCRIPT = ${JSON.stringify(script).replaceAll("${", "\\u0024{")};`,
		"",
	].join("\n");
}

if (import.meta.main) await writeFile(MODULE, await pageScriptModule());
