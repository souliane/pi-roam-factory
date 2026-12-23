// Runs every test that needs a browser, one after the other (`npm run browser`): everywhere else they are skipped. One
// that is skipped here, too, counts as failed.

import { spawnSync } from "node:child_process";
import { glob, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pluginFolders, ROOT } from "./repository.ts";
import { skippedIn, skippedWords } from "./skipped.ts";

const ARGS = [
	"--disable-warning=ExperimentalWarning",
	"--import=@earendil-works/pi-roam/v1/testing/register",
	"--test",
	"--test-concurrency=1",
	"--test-timeout=300000",
	"--test-reporter=spec",
	"--test-reporter-destination=stdout",
	`--test-reporter=${new URL("./skipped.ts", import.meta.url).href}`,
	"--test-reporter-destination=stdout",
];

if (process.env.CHROMIUM_BIN === undefined)
	throw new Error("Say in CHROMIUM_BIN where a Chromium is, such as CHROMIUM_BIN=/usr/bin/chromium npm run browser");

const folder = await mkdtemp(join(tmpdir(), "browser-tests-"));
const list = join(folder, "skipped");
await writeFile(list, "");
const env = { ...process.env, PI_ROAM_BROWSER_TESTS: "1", SKIPPED_TO: list };
const failed: string[] = [];
let count = 0;
for (const plugin of await pluginFolders()) {
	const cwd = join(ROOT, plugin);
	const files = await browserTestsIn(cwd);
	count += files.length;
	if (files.length > 0 && spawnSync("node", [...ARGS, ...files], { cwd, env, stdio: "inherit" }).status !== 0)
		failed.push(plugin);
}
const skipped = skippedIn(await readFile(list, "utf8"));
await rm(folder, { recursive: true });

if (count === 0) throw new Error("There is no test with BROWSER_SKIP: are they named in another way now?");
console.log(`${count} files with browser tests. Failed: ${failed.join(", ") || "none"}. ${skippedWords(skipped)}`);
process.exitCode = failed.length > 0 || skipped.length > 0 ? 1 : 0;

async function browserTestsIn(cwd: string): Promise<readonly string[]> {
	const files: string[] = [];
	for await (const file of glob("test/**/*.test.{ts,tsx}", { cwd }))
		if ((await readFile(join(cwd, file), "utf8")).includes("BROWSER_SKIP"))
			files.push(relative(cwd, join(cwd, file)));
	return files.toSorted((a, b) => a.localeCompare(b));
}
