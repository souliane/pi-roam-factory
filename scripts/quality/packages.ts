// Is every version exact, and every package in `package-lock.json` at least a week old and what the npm registry has under
// that name and version (`npm run packages`)? npm itself takes whatever address and checksum the file names.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Dist, inexact, isAsPublished, isTooNew, type Locked, REGISTRY } from "./package-age.ts";
import { packageFiles, ROOT } from "./repository.ts";

type Entry = Locked & { readonly name?: string; readonly version?: string; readonly link?: boolean };
type Named = Entry & { readonly version: string };
type Lock = { readonly packages: Readonly<Record<string, Entry>> };
type Wanted = Readonly<
	Partial<Record<"dependencies" | "devDependencies" | "overrides", Readonly<Record<string, string>>>>
>;
type Published = {
	readonly time: Readonly<Record<string, string>>;
	readonly versions: Readonly<Record<string, { readonly dist?: Dist }>>;
};

const FOLDER = "node_modules/";
const AT_ONCE = 12;

const lock: Lock = JSON.parse(await readFile(join(ROOT, "package-lock.json"), "utf8"));
/** Those that are something else than npm has under their name. */
const others: string[] = [];
const packages = new Map<string, Named[]>();
for (const [path, entry] of Object.entries(lock.packages)) {
	if (!path.includes(FOLDER) || entry.link) continue;
	const { version } = entry;
	const name = path.slice(path.lastIndexOf(FOLDER) + FOLDER.length);
	// With a name of its own it would be another package than its folder says.
	if (version === undefined || entry.name !== undefined) others.push(path);
	if (version === undefined) continue;
	packages.set(name, [...(packages.get(name) ?? []), { ...entry, version }]);
}
if (packages.size === 0) throw new Error("package-lock.json names no package.");

const now = Date.now();
const waiting = [...packages];
const tooNew = new Set<string>();
await Promise.all(Array.from({ length: AT_ONCE }, lookAtTheRest));

for (const found of [...tooNew].toSorted((a, b) => a.localeCompare(b)))
	console.error(`${found} is newer than a week: npm run lock -- fresh`);
for (const found of others)
	console.error(
		`${found} isn't what npm has under that name: install nothing, and look who changed package-lock.json`,
	);
const ranges: string[] = [];
for (const file of await packageFiles()) {
	const { dependencies, devDependencies, overrides }: Wanted = JSON.parse(await readFile(join(ROOT, file), "utf8"));
	for (const found of inexact({ ...dependencies, ...devDependencies, ...overrides })) ranges.push(`${file}: ${found}`);
}
for (const found of ranges) console.error(`${found} is no exact version.`);
console.log(`Looked at ${packages.size} packages.`);
process.exitCode = tooNew.size + others.length + ranges.length > 0 ? 1 : 0;

async function lookAtTheRest(): Promise<void> {
	for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) await lookAt(...next);
}

async function lookAt(name: string, entries: readonly Named[]): Promise<void> {
	const answer = await fetch(`${REGISTRY}${name.replace("/", "%2f")}`);
	if (!answer.ok) throw new Error(`The npm registry answers ${answer.status} for ${name}.`);
	const { time, versions }: Published = await answer.json();
	for (const entry of entries) {
		const { version } = entry;
		if (isTooNew(name, time[version], now)) tooNew.add(`${name}@${version}`);
		if (!isAsPublished(entry, versions[version]?.dist)) others.push(`${name}@${version}`);
	}
}
