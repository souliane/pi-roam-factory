// Runs every test but those of `test:update` and says what they leave out (`npm run coverage`): the whole must reach the
// limits in .c8rc.json and `FUNCTIONS`, and every line a change adds must run at least once. The change is the one since
// `BASE` (a commit; without it only the whole is judged), or the one in the file `CHANGE`, as `git diff --unified=0`
// writes it, where there is no git.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { bundlesIn, WHOLE } from "./bundles.ts";
import { addedLines, functionsIn, judgedLines, type Report } from "./changed-lines.ts";
import { diffIn } from "./git.ts";
import { c8Report, counting, toSources } from "./measured.ts";
import { noPast, sharedPast } from "./past.ts";
import { ROOT } from "./repository.ts";
import { skippedIn, skippedWords } from "./skipped.ts";

const FOLDER = WHOLE.folder;
const SKIPPED = join(FOLDER, "skipped");

/** How many of a hundred functions have to run. c8 would count those of a built facet twice (`functionsIn`). */
const FUNCTIONS = 93;

await rm(FOLDER, { recursive: true, force: true });
await mkdir(FOLDER);
await writeFile(SKIPPED, "");
const tested = [["test:scripts"], ["test", "--workspaces"], ["test:page", "--workspaces"]].map((script) =>
	succeeds("npm", ["run", ...script], { ...counting(WHOLE), SKIPPED_TO: SKIPPED }),
);
const ran = await toSources(WHOLE);
if (![...ran].some((url) => url.startsWith(pathToFileURL(bundlesIn(FOLDER)).href)))
	throw new Error("No built facet was counted: Pi Roam names or runs them in another way now.");
const isEnough = succeeds(process.execPath, c8Report(WHOLE), {});
const lcov = await readFile(join(FOLDER, "lcov.info"), "utf8");
const areFunctionsEnough = enoughFunctionsRan();
const isChangeRun = await everyChangedLineRuns();
console.log(skippedWords(skippedIn(await readFile(SKIPPED, "utf8"))));
process.exitCode = tested.every(Boolean) && isEnough && areFunctionsEnough && isChangeRun ? 0 : 1;

function succeeds(program: string, args: readonly string[], env: Readonly<Record<string, string>>): boolean {
	return spawnSync(program, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } }).status === 0;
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
	const report: Report = JSON.parse(await readFile(join(FOLDER, "coverage-final.json"), "utf8"));
	const missed = judgedLines(report, ROOT, addedLines(change)).notRun;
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
	return diffIn(ROOT, [past, "HEAD"]);
}
