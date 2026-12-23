// Nothing red gets into `main`. git asks this before the branch moves, however it moves: by a merge, a commit or a reset
// (`npm run gate:install` puts the hook in, for all worktrees of the clone). `npm run gate` asks the same about the branch
// one is on, as it would be once merged into main.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync } from "node:fs";
import { chmod, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Faults, refusal } from "./faults.ts";
import { ROOT } from "./repository.ts";
import { waitForTurn } from "./turn.ts";

/** What people install. */
const GUARDED = "main";
const NOTHING = /^0+$/;

/** How long one program may take. */
const STEP_MOST_MS = 4 * 60_000;

/** What the checks go by. */
const RULES = [
	"scripts/quality",
	"biome.jsonc",
	"knip.jsonc",
	".jscpd.json",
	".dependency-cruiser.mjs",
	".dependency-cruiser.borders.mjs",
	"tsconfig.json",
	"package.json",
	"package-lock.json",
];

/** The clone one stands in. The hook runs from the gate's own copy, outside of it, and says which one it is. */
const CLONE = process.env.GATE_CLONE ?? git(process.cwd(), "rev-parse", "--path-format=absolute", "--git-common-dir");
const FOLDER = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "factory-gate");

const [what = "", ...rest] = process.argv.slice(2);
if (what === "install") await install();
else if (what === "moves") await judge(rest[0] ?? "", rest[1] ?? "", rest[1] ?? "");
else {
	const head = git(process.cwd(), "rev-parse", "HEAD");
	const [merged = ""] = git(process.cwd(), "merge-tree", "--write-tree", GUARDED, head).split("\n");
	await judge(GUARDED, head, merged);
}

/** `tree`: what the branch would hold; `commit`: with whose messages. */
async function judge(branch: string, commit: string, tree: string): Promise<void> {
	if (branch !== GUARDED || NOTHING.test(commit)) return;
	const old = spawnSync("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], at(CLONE)).stdout.trim();
	if (old === commit) return;
	await waitForTurn(FOLDER, `${process.cwd()} for ${branch}`);
	const folder = join(FOLDER, "laid-out");
	await layOut(tree, folder);
	await installPackages(folder);
	const after = await faultsAfter(tree, folder);
	const reasonsForWeaker = old === "" ? [] : withoutReason(folder, old, commit);

	const reasons = [...refusal(after), ...reasonsForWeaker];
	for (const reason of reasons) console.error(`gate: ${reason}`);
	if (reasons.length > 0) {
		console.error(`gate: ${branch} stays where it is. \`npm run check\` says more; \`npm run gate\` asks again.`);
		console.error("gate: after a merge that was held back, `git merge --abort` or `git reset --merge` tidies up.");
		process.exitCode = 1;
		return;
	}
	if (commit !== tree) console.log(`gate: this may be merged into ${branch}.`);
}

/** Puts what a commit holds into the gate's own folder, and leaves the packages there. */
async function layOut(tree: string, folder: string): Promise<void> {
	await mkdir(folder, { recursive: true });
	for (const name of await readdir(folder))
		if (!name.startsWith("node_modules")) await rm(join(folder, name), { recursive: true });
	unpack(["archive", tree], folder);
}

function unpack(archive: readonly string[], folder: string): void {
	const packed = spawnSync("git", archive, { ...at(CLONE), encoding: "buffer" });
	const unpacked = spawnSync("tar", ["-x", "-C", folder], { input: packed.stdout });
	if (packed.status !== 0 || unpacked.status !== 0)
		throw new Error(`The gate can't lay out ${archive[1]}: ${packed.stderr}${unpacked.stderr}`);
}

/** Those the lock file names; nothing to do while it is the one they were installed from. */
async function installPackages(folder: string): Promise<void> {
	const lock = join(folder, "package-lock.json");
	const installed = join(folder, "node_modules.lock");
	if (existsSync(installed) && (await readFile(installed, "utf8")) === (await readFile(lock, "utf8"))) return;
	await rm(installed, { force: true });
	// Into a file: a program npm leaves behind would hold a pipe open, and this would wait for its end.
	const said = join(FOLDER, "npm.txt");
	const out = openSync(said, "w");
	const args = ["ci", "--ignore-scripts", "--no-audit", "--no-fund"];
	const npm = spawnSync("npm", args, { cwd: folder, stdio: ["ignore", out, out], timeout: STEP_MOST_MS });
	closeSync(out);
	if (npm.status !== 0) throw new Error(`The gate can't install the packages: ${await readFile(said, "utf8")}`);
	await copyFile(lock, installed);
}

/** The faults of the change, counted once: `npm run gate` before a merge leaves the merge nothing to count. */
async function faultsAfter(tree: string, folder: string): Promise<Faults> {
	const file = kept(tree);
	if (!existsSync(file)) await writeFile(file, JSON.stringify(faultsOf(folder)));
	return JSON.parse(await readFile(file, "utf8"));
}

/** Where the faults of `tree` are kept: by its files and its rules. */
function kept(tree: string): string {
	const rules = git(CLONE, "ls-tree", tree, ...RULES);
	const name = createHash("sha256")
		.update(`${git(CLONE, "rev-parse", `${tree}^{tree}`)}\n${rules}`)
		.digest("hex");
	return join(FOLDER, `${name}.json`);
}

function faultsOf(folder: string): Faults {
	const { stdout, stderr } = spawnSync("npm", ["run", "--silent", "check", "--", "--json"], {
		cwd: folder,
		encoding: "utf8",
		timeout: STEP_MOST_MS,
	});
	if (!stdout.startsWith("{")) throw new Error(`The checks didn't run: ${stdout}${stderr}`);
	return JSON.parse(stdout);
}

/** What is weaker in the change and nobody said why. */
function withoutReason(folder: string, old: string, commit: string): readonly string[] {
	const { status, stderr } = spawnSync("node", ["scripts/quality/commit.ts", "since", old, commit], {
		cwd: folder,
		encoding: "utf8",
		timeout: STEP_MOST_MS,
		env: { ...process.env, GIT_DIR: CLONE },
	});
	return status === 0 ? [] : stderr.trim().split("\n");
}

/** One small hook, since git asks it at every move of every branch: only for ours it starts Node. */
async function install(): Promise<void> {
	const hook = join(CLONE, "hooks", "reference-transaction");
	const mark = "# The gate of main (scripts/quality/gate.ts).";
	if (existsSync(hook) && !(await readFile(hook, "utf8")).includes(mark))
		throw new Error(`There is another hook already: ${hook}`);
	const home = join(FOLDER, "gate");
	await mkdir(home, { recursive: true });
	for (const name of ["gate.ts", "faults.ts", "repository.ts", "turn.ts"])
		await copyFile(join(ROOT, "scripts/quality", name), join(home, name));
	await writeFile(
		hook,
		`#!/bin/sh
${mark}
[ "$1" = prepared ] || exit 0
while read -r _ new ref; do
  case "$ref" in
    refs/heads/main) branch=\${ref#refs/heads/} commit=$new ;;
  esac
done
[ -n "$commit" ] || exit 0
clone=$(git rev-parse --path-format=absolute --git-common-dir)
unset $(git rev-parse --local-env-vars)
PATH="${join(process.execPath, "..")}:$PATH" GATE_CLONE="$clone" exec nice -n 19 node "${home}/gate.ts" moves "$branch" "$commit"
`,
	);
	await chmod(hook, 0o755);
	console.log(`The gate stands: ${hook}`);
}

function git(cwd: string, ...args: readonly string[]): string {
	const { status, stdout, stderr } = spawnSync("git", args, at(cwd));
	if (status !== 0) throw new Error(`git ${args[0]} failed: ${stdout}${stderr}`);
	return stdout.trim();
}

function at(cwd: string) {
	return { cwd, encoding: "utf8", maxBuffer: 2 ** 28, timeout: STEP_MOST_MS } as const;
}
