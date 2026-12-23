// The quick run for a pull request in a copy of this repository. It says what it left out, since the whole run comes only once per
// version. `node scripts/quality/quick.ts <the commit the change begins at>`

import { spawnSync } from "node:child_process";
import { appendFile, glob, readFile } from "node:fs/promises";
import { join } from "node:path";
import { git } from "./git.ts";
import { sharedPast } from "./past.ts";
import { chosen, inWords, type TestFile } from "./quick-choice.ts";
import { pluginFolders, ROOT } from "./repository.ts";

const choice = chosen(changedSince(process.argv[2] ?? "origin/main"), await testFiles());
console.log(inWords(choice));
const { GITHUB_STEP_SUMMARY } = process.env;
if (GITHUB_STEP_SUMMARY !== undefined) await appendFile(GITHUB_STEP_SUMMARY, inWords(choice));
const all = (await pluginFolders()).flatMap((folder) => {
	const mine = choice.run.filter((file) => file.startsWith(`${folder}/`));
	return [
		succeeds(
			folder,
			mine.filter((file) => file.endsWith(".ts")),
			"register",
		),
		succeeds(
			folder,
			mine.filter((file) => file.endsWith(".tsx")),
			"page",
		),
	];
});
process.exitCode = all.every(Boolean) ? 0 : 1;

async function testFiles(): Promise<readonly TestFile[]> {
	const files: TestFile[] = [];
	for (const folder of await pluginFolders())
		for await (const file of glob("test/**/*.test.{ts,tsx}", { cwd: join(ROOT, folder) }))
			files.push({ name: `${folder}/${file}`, text: await readFile(join(ROOT, folder, file), "utf8") });
	return files.toSorted((a, b) => a.name.localeCompare(b.name));
}

function changedSince(base: string): readonly string[] {
	const past = sharedPast(base);
	if (past === null) throw new Error(`Nothing here grew from ${base}: there is no change to test quickly.`);
	return git("diff", "--name-only", past, "HEAD")
		.split("\n")
		.filter((file) => file !== "");
}

/** The files of one plugin and one kind, as its own `npm test` runs them. */
function succeeds(folder: string, files: readonly string[], kind: "register" | "page"): boolean {
	if (files.length === 0) return true;
	const args = [
		"--disable-warning=ExperimentalWarning",
		`--import=@earendil-works/pi-roam/v1/testing/${kind}`,
		"--test",
		"--test-timeout=120000",
		...(kind === "page" ? ["--test-force-exit"] : []),
		...files.map((file) => file.slice(folder.length + 1)),
	];
	return spawnSync("node", args, { cwd: join(ROOT, folder), stdio: "inherit" }).status === 0;
}
