// The Node this is made for stands in one place, `.node-version`: GitHub's machines take exactly that one. Whatever else
// names a version has to agree, and it is new enough for Pi Roam.

import { glob, readFile } from "node:fs/promises";
import { join } from "node:path";
import { packageFiles, ROOT } from "./repository.ts";

/** A file's name and what it says. */
export type Text = { readonly name: string; readonly text: string };

const EXACT = /^\d+\.\d+\.\d+$/;

/** One sentence for each place that says something else. `needed`: what Pi Roam asks for, such as `>=26.15.1`. */
export function disagreements(version: string, needed: string, texts: readonly Text[]): readonly string[] {
	if (!EXACT.test(version)) return [`.node-version has to name one exact version, not "${version}".`];
	const least = needed.replace(/^>=/, "");
	const tooOld = isOlder(version, least) ? [`.node-version is ${version}, but Pi Roam needs ${needed}.`] : [];
	return [...tooOld, ...texts.flatMap((text) => inText(version, text))];
}

function inText(version: string, { name, text }: Text): readonly string[] {
	if (name.endsWith(".yml"))
		return /^\s*node-version:/m.test(text) ? [`${name} names a version itself: use node-version-file.`] : [];
	if (name.endsWith("package.json")) {
		const { engines }: { readonly engines?: { readonly node?: string } } = JSON.parse(text);
		return engines?.node === `>=${version}` ? [] : [`${name} asks for ${engines?.node}, not >=${version}.`];
	}
	return [...text.matchAll(/\bNode (?:v|\.js )?(\d+\.\d+\.\d+)/g)]
		.filter(([, named]) => named !== version)
		.map(([said]) => `${name} says ${said}, not ${version}.`);
}

function isOlder(version: string, least: string): boolean {
	return version.localeCompare(least, "en", { numeric: true }) < 0;
}

async function read(name: string): Promise<Text> {
	return { name, text: await readFile(join(ROOT, name), "utf8") };
}

async function filesToRead(): Promise<readonly string[]> {
	const names = [...(await packageFiles())];
	// What was true of an older version stays in the changelog. The evals' shop is a project of its own.
	const exclude = ["**/node_modules/**", "**/CHANGELOG.md", "evals/**", "coverage/**", ".site/**"];
	for await (const name of glob(["**/*.md", ".github/workflows/*.yml"], { cwd: ROOT, exclude })) names.push(name);
	return names;
}

if (import.meta.main) {
	const { text } = await read(".node-version");
	const roam = await read("node_modules/@earendil-works/pi-roam/package.json");
	const { engines }: { readonly engines: { readonly node: string } } = JSON.parse(roam.text);
	const names = await filesToRead();
	const faults = disagreements(text.trim(), engines.node, await Promise.all(names.map(read)));
	console.log(`Read: ${names.toSorted().join(" ")}`);
	for (const fault of faults) console.error(fault);
	console.error(`Found ${faults.length} errors.`);
	process.exitCode = faults.length > 0 ? 1 : 0;
}
