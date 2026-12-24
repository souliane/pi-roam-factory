// git's hooks of this clone, for all its worktrees: the checks before each commit, its message, the gate of main, and no
// push of a workflow that nobody has read.
// `npm run hooks:install` writes them, and `npm run check` is red in a clone without them: a check that nobody wired is
// none. They run what the folder brings in which somebody commits, so they still work once the one that wrote them is gone.

import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { chmod, copyFile, mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ROOT } from "./repository.ts";

/** Goes up when the hooks change in a way that matters: an older one counts as missing. */
export const VERSION = 4;
const MARK = /^# Factory's own hooks, version (\d+)/m;

const GATE = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "factory-gate", "gate");
export const GATE_FILES = ["gate.ts", "faults.ts", "turn.ts"];
const CONFIG = ".pre-commit-config.yaml";

export type Hook = { readonly name: string; readonly text: string };

/** `node`: the folder of the Node that installs them, for a terminal that finds none or an old one. */
export function hooks(node: string): readonly Hook[] {
	return [
		prekHook("pre-commit", "pre-commit", node),
		// git asks another hook where a merge makes the commit; the checks are the same.
		prekHook("pre-merge-commit", "pre-commit", node),
		prekHook("commit-msg", "commit-msg", node),
		gateHook(node),
		pushHook(),
	];
}

function head(what: string): string {
	return `#!/bin/sh
# Factory's own hooks, version ${VERSION} (scripts/quality/hooks.ts, \`npm run hooks:install\`): ${what}
`;
}

/** Another history of the clone may have no checks of this kind; one that has them can't be rid of them by a deletion. */
function prekHook(name: string, type: string, node: string): Hook {
	const text = `${head(`what ${CONFIG} says.`)}here=$(git rev-parse --show-toplevel)
if [ ! -f "$here/${CONFIG}" ]; then
	git cat-file -e "HEAD:${CONFIG}" 2> /dev/null || exit 0
	echo "${CONFIG} is gone here, and with it every check: git checkout HEAD -- ${CONFIG}" >&2
	exit 1
fi
if [ ! -x "$here/node_modules/.bin/prek" ]; then
	echo "The checks can't run in this folder: npm ci --ignore-scripts first." >&2
	exit 1
fi
PATH="${node}:$here/node_modules/.bin:$PATH" exec "$here/node_modules/.bin/prek" hook-impl \\
	--hook-type=${type} --hook-dir="$(dirname "$0")" --script-version=4 -- "$@"
`;
	return { name, text };
}

/** Small, since git asks it at every move of every branch: only for main it starts Node. What GitHub has is judged. */
function gateHook(node: string): Hook {
	const text = `${head("nothing red gets into main.")}[ "$1" = prepared ] || exit 0
while read -r _ new ref; do
	[ "$ref" = refs/heads/main ] && commit=$new
done
[ -n "\${commit:-}" ] && [ "$commit" != "$(git rev-parse --quiet --verify refs/remotes/origin/main)" ] || exit 0
clone=$(git rev-parse --path-format=absolute --git-common-dir)
unset $(git rev-parse --local-env-vars)
PATH="${node}:$PATH" GATE_CLONE="$clone" exec nice -n 19 node "${GATE}/gate.ts" moves main "$commit"
`;
	return { name: "reference-transaction", text };
}

/**
 * A workflow runs with the repository's rights as soon as it is on GitHub, before anybody has looked at it. This helps against
 * a mistake and is no lock: whoever means to can go round it.
 */
function pushHook(): Hook {
	const text = `${head("no workflow gets onto GitHub unread.")}[ "\${WORKFLOWS_READ:-}" != yes ] || exit 0
while read -r _ commit ref _; do
	case $ref in refs/heads/*) ;; *) continue ;; esac
	case $commit in *[!0]*) ;; *) continue ;; esac
	changed=$(git log --full-history -c --no-renames --name-only --format= "$commit" --not --remotes="$1" -- ':(icase).github') || exit 1
	[ -n "$changed" ] || continue
	echo "This push is refused: it changes $(echo "$changed" | sort -u | tr '\\n' ' ')and a maintainer reads that first (CONTRIBUTING.md)." >&2
	exit 1
done
`;
	return { name: "pre-push", text };
}

/** What is wrong with a hook: `text`: what stands there, `null` when nothing does or it can't be run. */
export function hookFault(name: string, text: string | null): string | null {
	const version = Number(MARK.exec(text ?? "")?.[1] ?? 0);
	return version >= VERSION ? null : `git has no hook ${name} here, or an old one: npm run hooks:install`;
}

/** Where git looks for the hooks of this clone; `null`: there is no git here, as in a copy or an unpacked archive. */
export function hooksFolder(root: string): string | null {
	const git = (...args: readonly string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
	const top = git("rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir");
	const [folder, common] = top.stdout.trim().split("\n");
	// Another repository around this folder is none of ours.
	return top.status === 0 && folder !== undefined && common !== undefined && join(folder, "/") === root
		? join(common, "hooks")
		: null;
}

function readHook(file: string): string | null {
	// biome-ignore lint/plugin: missing, or not to be run: both are the answer
	try {
		accessSync(file, constants.X_OK);
		return readFileSync(file, "utf8");
	} catch {
		return null;
	}
}

/** Writes them all. Each beside its place first: whoever commits in that moment reads a whole one, the old or the new. */
export async function install(folder: string): Promise<void> {
	await mkdir(folder, { recursive: true });
	await mkdir(GATE, { recursive: true });
	const all = hooks(dirname(process.execPath)).map(({ name, text }) => ({ file: join(folder, name), text }));
	const others = all.find(({ file }) => existsSync(file) && !isOurs(readFileSync(file, "utf8")));
	if (others !== undefined) throw new Error(`There is another hook already: ${others.file}`);
	for (const file of GATE_FILES) {
		await copyFile(join(ROOT, "scripts/quality", file), join(GATE, `${file}.new`));
		await rename(join(GATE, `${file}.new`), join(GATE, file));
	}
	for (const { file, text } of all) {
		await writeFile(`${file}.new`, text);
		await chmod(`${file}.new`, 0o755);
		await rename(`${file}.new`, file);
	}
}

/** Written by this file, by prek, or by the gate before this file was there. */
function isOurs(text: string): boolean {
	return MARK.test(text) || text.includes("File generated by prek") || text.includes("# The gate of main");
}

/** One sentence for each hook that isn't there as it should be, and for a clone that looks for them elsewhere. */
export function faultsIn(folder: string): readonly string[] {
	const { stdout } = spawnSync("git", ["config", "--local", "--get", "core.hooksPath"], {
		cwd: folder,
		encoding: "utf8",
	});
	const elsewhere = stdout.trim();
	return [
		...(elsewhere === ""
			? []
			: [`git looks for hooks in ${elsewhere} here: git config --local --unset core.hooksPath`]),
		...hooks("").flatMap(({ name }) => hookFault(name, readHook(join(folder, name))) ?? []),
	];
}

/**
 * Whether what the hooks run is as the default branch has it. A branch nobody has merged yet writes nothing for the
 * whole clone, and isn't told that its own newer hooks are missing.
 */
export function isMerged(root: string): boolean {
	const files = ["hooks.ts", ...GATE_FILES].map((file) => `scripts/quality/${file}`);
	const git = (...args: readonly string[]) => spawnSync("git", args, { cwd: root }).status === 0;
	return git("cat-file", "-e", `origin/HEAD:${files[0]}`) && git("diff", "--quiet", "origin/HEAD", "--", ...files);
}

/** `install`: what somebody does by hand, on any branch. `install --if-merged`: what a session's setup does by itself. */
export async function installAt(folder: string | null, onlyMerged: boolean, root = ROOT): Promise<string> {
	if (folder === null) throw new Error("There is no git here to install hooks for.");
	if (faultsIn(folder).length === 0) return `The hooks stand in ${folder} already.`;
	if (onlyMerged && !isMerged(root)) return "The hooks change on this branch: they are installed once it is merged.";
	await install(folder);
	return `The hooks stand in ${folder}.`;
}

if (import.meta.main) {
	const folder = hooksFolder(ROOT);
	if (process.argv[2] === "install") console.log(await installAt(folder, process.argv[3] === "--if-merged"));
	else {
		// GitHub's machine commits nothing.
		const isAsked = folder !== null && !process.env.CI && isMerged(ROOT);
		const faults = isAsked ? faultsIn(folder) : [];
		for (const fault of faults) console.error(fault);
		console.error(`Found ${faults.length} errors.`);
		process.exitCode = faults.length > 0 ? 1 : 0;
	}
}
