// Runs the test files one names and says which changed lines none of them ran
// (`npm run coverage:some -- <base> <test files>`), judged as `npm run coverage` judges them, without its limits for the
// whole. The change is the one since `base`, as the files stand now, in the repository this is started in. It counts in
// a folder of its own outside of it, so that nothing is left there, however it ends.

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { constants, tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Run } from "./bundles.ts";
import { addedLines, judgedLines, type Report } from "./changed-lines.ts";
import { diffIn, gitIn } from "./git.ts";
import { c8Report, counting, toSources } from "./measured.ts";
import { type Kind, testArgs } from "./node-test.ts";
import { sharedPast } from "./past.ts";

const USAGE =
	"Name a commit the change began at, and test files: npm run coverage:some -- origin/main plugins/todo/test/items.test.ts";
/** A test file of a plugin, or of `scripts`, from the root. */
const TEST_FILE = /^(?:(plugins\/[^/]+)|scripts\/[^/]+)\/test\/.+\.test\.tsx?$/;
/** How long a test file's process may stay after its last test. Those that end by themselves need half of it at most. */
const STAYS_MS = 10_000;

/** `file`: from `folder`, where it is run. */
type TestFile = { readonly folder: string; readonly kind: Kind; readonly file: string };

const root = process.cwd();
let child: ChildProcess | undefined;
let stoppedBy: NodeJS.Signals | undefined;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, stop);

const [base, ...named] = process.argv.slice(2);
if (base === undefined || named.length === 0) refuse(USAGE);
const files = [...new Set(named.map((name) => relative(root, resolve(root, name))))].map(testFile);
const past = sharedPast(base, "HEAD", root);
if (past === null) refuse(`Nothing here grew from ${base}: there is no change to judge.`);

const run: Run = { root, folder: mkdtempSync(join(tmpdir(), "coverage-some-")) };
process.on("exit", () => rmSync(run.folder, { recursive: true, force: true }));
const change = changeSince(past);
const open = join(run.folder, "open");
const isPassed = await testsPass();
await toSources(run);
if (!(await node([...c8Report(run), "--reporter=json", "--check-coverage=false"], {})))
	throw new Error("c8 wrote no report.");
const report: Report = JSON.parse(readFileSync(join(run.folder, "coverage-final.json"), "utf8"));
const { all, notRun } = judgedLines(report, root, addedLines(change));

// A file may be named twice: by its own process, and by the runner.
const stayed = new Set(existsSync(open) ? readFileSync(open, "utf8").split("\n").filter(Boolean) : []);
for (const file of stayed)
	console.error(`${relative(root, file)} doesn't end by itself after its tests: close what it opens.`);
for (const line of notRun) console.error(`None of these tests runs the changed line ${line}.`);
if (notRun.length === 0) console.log(`Nothing is missing: these tests ran every changed line judged (${all} of them).`);
process.exitCode = isPassed && stayed.size === 0 && notRun.length === 0 ? 0 : 1;

function refuse(why: string): never {
	console.error(why);
	process.exit(1);
}

function stop(signal: NodeJS.Signals): void {
	stoppedBy = signal;
	if (child === undefined) end(signal);
	// Node's test runner takes the processes of its files with it.
	child.kill("SIGTERM");
}

function end(signal: NodeJS.Signals): never {
	process.exit(128 + constants.signals[signal]);
}

function testFile(path: string): TestFile {
	const found = TEST_FILE.exec(path);
	if (found === null || !existsSync(join(root, path))) refuse(`No test file of a plugin or of scripts: ${path}`);
	const [, plugin] = found;
	if (plugin === undefined) return { folder: ".", kind: null, file: path };
	const kind = path.endsWith(".tsx") ? "page" : "register";
	return { folder: plugin, kind, file: relative(plugin, path) };
}

/** What changed since `commit`, as the files stand now, those git doesn't know yet too: told to an index of its own. */
function changeSince(commit: string): string {
	const env = { GIT_INDEX_FILE: join(run.folder, "index") };
	gitIn(root, ["read-tree", "HEAD"], env);
	gitIn(root, ["add", "--intent-to-add", "--all"], env);
	return diffIn(root, [commit], env);
}

/**
 * One folder and set-up after the other, and two files of it at a time. Page tests too run without
 * `--test-force-exit`, unlike in `npm run test:page`: it would hide a file that stays open.
 */
async function testsPass(): Promise<boolean> {
	// The runner itself takes `--require` alone, not `--import`.
	const watch = `--require=${fileURLToPath(new URL("./ends.ts", import.meta.url))}`;
	const env = {
		...process.env,
		...counting(run),
		ENDLESS_TO: open,
		ENDLESS_AFTER_MS: String(STAYS_MS),
		// With it, Node takes a runner for a test of another one, and runs nothing.
		NODE_TEST_CONTEXT: undefined,
	};
	let isPassed = true;
	for (const [folder, inFolder] of Map.groupBy(files, (each) => each.folder))
		for (const [kind, group] of Map.groupBy(inFolder, (each) => each.kind)) {
			const names = group.map(({ file }) => file);
			const args = testArgs(kind, [watch, "--test-concurrency=2"], names);
			isPassed = (await node(args, { cwd: join(root, folder), env })) && isPassed;
		}
	return isPassed;
}

/** Whether `node` ends well. When this program was told to stop meanwhile, it does so now. */
async function node(args: readonly string[], options: { cwd?: string; env?: NodeJS.ProcessEnv }): Promise<boolean> {
	child = spawn(process.execPath, args, { cwd: root, stdio: "inherit", ...options });
	const [status] = await once(child, "close");
	child = undefined;
	if (stoppedBy !== undefined) end(stoppedBy);
	return status === 0;
}
