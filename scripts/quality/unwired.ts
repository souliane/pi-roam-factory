// What is there and leads to nothing, inside something that is used, so that knip doesn't see it: a text no page and no
// card says, and a script nobody starts.

import { glob, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { ROOT } from "./repository.ts";

/** Files by their names from the root. */
export type Files = ReadonlyMap<string, string>;

/** One sentence for each. `files`: those that run, and those that start a script or tell a person to; no tests. */
export function unwired(files: Files): readonly string[] {
	return [...files].flatMap(([name, text]) => [
		...(/(^|\/|-)(texts|messages)\.ts$/.test(name) ? unsaid(name, text, files) : []),
		...(/^scripts\/.+\.(ts|sh)$/.test(name) && !isIn(basename(name), files, name)
			? [`${name}: nothing starts this script.`]
			: []),
	]);
}

/** The texts of a file that nobody names, whole or as the end of a composed name; the way out is a comment above. */
function unsaid(file: string, text: string, files: Files): readonly string[] {
	// An object that is asked by a value in its own file is a table, no list of texts.
	const plain = text.replace(/^const (\w+)[^\n]*\{\n[\s\S]*?^\}/gm, (whole, name) =>
		text.includes(`${name}[`) ? "" : whole,
	);
	const starts = [...files.values()].flatMap((each) =>
		[...each.matchAll(/`(\w+)\$\{[^`{}]*\}`/g)].map(([, start = ""]) => start),
	);
	return [...plain.matchAll(/(\/\/ said by: .*\n)?^\t(\w+):/gm)]
		.filter(([, isSaid]) => isSaid === undefined)
		.map(([, , key = ""]) => key)
		.filter((key) => !starts.some((start) => key.startsWith(start)))
		.filter((key) => !isIn(key, files, file) && !new RegExp(`["'.]${key}\\b`).test(text))
		.map(
			(key) => `${file}: no page and no card says the text ${key}. Take it out, or say above it: // said by: <what>`,
		);
}

function isIn(word: string, files: Files, besides: string): boolean {
	const pattern = new RegExp(`(?<![\\w-])${word.replaceAll(".", "\\.")}(?!\\w)`);
	return [...files].some(([name, text]) => name !== besides && pattern.test(text));
}

if (import.meta.main) {
	const files = new Map<string, string>();
	const exclude = ["**/node_modules/**", "**/test/**", "**/*.generated.ts", "**/CHANGELOG.md", ".site/**"];
	const run = [
		"{plugins,scripts}/**/*.{ts,tsx,sh}",
		"**/package.json",
		"biome.jsonc",
		".factory/*",
		".github/workflows/*.yml",
	];
	for await (const name of glob([...run, "**/*.md", ".pre-commit-config.yaml"], { cwd: ROOT, exclude }))
		files.set(name, await readFile(join(ROOT, name), "utf8"));
	if (files.size < 300) throw new Error(`Only ${files.size} files were found: do they lie elsewhere now?`);
	const faults = unwired(files);
	for (const fault of faults) console.error(fault);
	console.error(`Found ${faults.length} errors.`);
	process.exitCode = faults.length > 0 ? 1 : 0;
}
