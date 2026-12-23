// Runs every test and says what they leave out (`npm run coverage`): the whole must reach the limits in .c8rc.json and
// `FUNCTIONS`, and every line a change adds must run at least once. The change is the one since `BASE` (a commit; without it only the
// whole is judged), or the one in the file `CHANGE`, as `git diff --unified=0` writes it, where there is no git.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BUNDLES, bundleFile, completeTheMaps } from "./bundles.ts";
import { addedLines, functionsIn, linesNotRun } from "./changed-lines.ts";
import { noPast, sharedPast } from "./past.ts";
import { ROOT } from "./repository.ts";
import { skippedIn, skippedWords } from "./skipped.ts";

const FOLDER = join(ROOT, "coverage");
const RAW = join(FOLDER, "raw");
const SKIPPED = join(FOLDER, "skipped");

/** How many of a hundred functions have to run. c8 would count those of a built facet twice (`functionsIn`). */
const FUNCTIONS = 93;

type Script = { readonly url: string };
type Raw = { readonly result: readonly Script[] };

await rm(FOLDER, { recursive: true, force: true });
await mkdir(FOLDER);
await writeFile(SKIPPED, "");
const tested = [["test:scripts"], ["test", "--workspaces"], ["test:page", "--workspaces"]].map((script) =>
	succeeds("npm", ["run", ...script], {
		NODE_V8_COVERAGE: RAW,
		SKIPPED_TO: SKIPPED,
		NODE_OPTIONS: `--import=${new URL("./keep-bundles.ts", import.meta.url).href}`,
	}),
);
await keepOnlyOurs();
await completeTheMaps();
const isEnough = succeeds("npx", ["c8", "report"], {});
const lcov = await readFile(join(FOLDER, "lcov.info"), "utf8");
const areFunctionsEnough = enoughFunctionsRan();
const isChangeRun = await everyChangedLineRuns();
console.log(skippedWords(skippedIn(await readFile(SKIPPED, "utf8"))));
process.exitCode = tested.every(Boolean) && isEnough && areFunctionsEnough && isChangeRun ? 0 : 1;

function succeeds(program: string, args: readonly string[], env: Readonly<Record<string, string>>): boolean {
	return spawnSync(program, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } }).status === 0;
}

/** Points each script that ran from memory to its kept file, and drops what isn't ours. */
async function keepOnlyOurs(): Promise<void> {
	const ran = new Set<string>();
	for (const name of await readdir(RAW)) {
		const file = join(RAW, name);
		const raw: Raw = JSON.parse(await readFile(file, "utf8"));
		const result = raw.result.map(atItsFile).filter(({ url }) => isOurs(url));
		for (const { url } of result) ran.add(url);
		await writeFile(file, JSON.stringify({ ...raw, result }));
	}
	if (![...ran].some((url) => url.startsWith(pathToFileURL(BUNDLES).href)))
		throw new Error("No built facet was counted: Pi Roam names or runs them in another way now.");
}

function atItsFile(script: Script): Script {
	const kept = bundleFile(decodeURIComponent(script.url));
	return kept === null ? script : { ...script, url: pathToFileURL(join(BUNDLES, kept)).href };
}

function isOurs(url: string): boolean {
	if (!url.startsWith("file:")) return false;
	const path = relative(ROOT, fileURLToPath(url));
	return /^(plugins|scripts|coverage\/bundles)\//.test(path) && !path.includes("node_modules");
}

function enoughFunctionsRan(): boolean {
	const { all, notRun } = functionsIn(lcov);
	const share = (100 * (all - notRun.length)) / all;
	console.log(`Functions: ${share.toFixed(2)} % of ${all} ran, ${FUNCTIONS} % have to.`);
	if (share >= FUNCTIONS) return true;
	console.error(`Never run: ${notRun.join(", ")}`);
	return false;
}

async function everyChangedLineRuns(): Promise<boolean> {
	const change = await changeToJudge();
	if (change === null) return true;
	const missed = linesNotRun(lcov, addedLines(change));
	for (const line of missed) console.error(`No test runs the changed line ${line}.`);
	return missed.length === 0;
}

async function changeToJudge(): Promise<string | null> {
	const { BASE, CHANGE } = process.env;
	if (CHANGE !== undefined && existsSync(CHANGE)) return await readFile(CHANGE, "utf8");
	if (!BASE || /^0+$/.test(BASE)) return null;
	const past = sharedPast(BASE);
	if (past === null) {
		console.log(noPast(BASE));
		return null;
	}
	const git = spawnSync("git", ["diff", "--unified=0", past, "HEAD"], { cwd: ROOT, encoding: "utf8" });
	if (git.status !== 0) throw new Error(`git can't show the change since ${BASE}: ${git.stderr}`);
	return git.stdout;
}
