// Is every version exact, and every package in `package-lock.json` at least a week old (`npm run packages`)? Asks the npm
// registry.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { inexact, isTooNew, REGISTRY } from "./package-age.ts";
import { packageFiles, ROOT } from "./repository.ts";

type Lock = { readonly packages: Readonly<Record<string, { readonly version?: string; readonly link?: boolean }>> };
type Wanted = Readonly<
	Partial<Record<"dependencies" | "devDependencies" | "overrides", Readonly<Record<string, string>>>>
>;
type Published = { readonly time: Readonly<Record<string, string>> };

const FOLDER = "node_modules/";
const AT_ONCE = 12;

const lock: Lock = JSON.parse(await readFile(join(ROOT, "package-lock.json"), "utf8"));
const versions = new Map<string, Set<string>>();
for (const [path, { version, link }] of Object.entries(lock.packages)) {
	if (!path.includes(FOLDER) || link || version === undefined) continue;
	const name = path.slice(path.lastIndexOf(FOLDER) + FOLDER.length);
	versions.set(name, (versions.get(name) ?? new Set()).add(version));
}
if (versions.size === 0) throw new Error("package-lock.json names no package.");

const now = Date.now();
const waiting = [...versions];
const tooNew: string[] = [];
await Promise.all(Array.from({ length: AT_ONCE }, lookAtTheRest));

for (const found of tooNew.toSorted((a, b) => a.localeCompare(b)))
	console.error(`${found} is newer than a week: npm run lock -- fresh`);
const ranges: string[] = [];
for (const file of await packageFiles()) {
	const { dependencies, devDependencies, overrides }: Wanted = JSON.parse(await readFile(join(ROOT, file), "utf8"));
	for (const found of inexact({ ...dependencies, ...devDependencies, ...overrides })) ranges.push(`${file}: ${found}`);
}
for (const found of ranges) console.error(`${found} is no exact version.`);
console.log(`Looked at ${versions.size} packages.`);
process.exitCode = tooNew.length + ranges.length > 0 ? 1 : 0;

async function lookAtTheRest(): Promise<void> {
	for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
		const [name, used] = next;
		const answer = await fetch(`${REGISTRY}${name.replace("/", "%2f")}`);
		if (!answer.ok) throw new Error(`The npm registry answers ${answer.status} for ${name}.`);
		const { time }: Published = await answer.json();
		for (const version of used) if (isTooNew(name, time[version], now)) tooNew.push(`${name}@${version}`);
	}
}
