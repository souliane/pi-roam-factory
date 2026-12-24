// The guard of the sessions' folders (`push-guard.ts`) on the disk: written into the clone, and set in each folder's own
// git settings, which win over the clone's. A repository's tools install hooks of their own, such as pre-commit, prek and
// husky: they do so while its setup runs, into the clone's own place, and the guard calls them from there.

import { exists, git, makeFolder, writeProgram, writeText } from "./gh.ts";
import { hookFiles, linesFor, OWN_BRANCH, PASSAGES, type Rules } from "./push-guard.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

const HOOKS_PATH = "core.hooksPath";
const KINDS = ["work", "review"] as const;
const DISK_MS = 40_000;

/**
 * Writes the guard into `clone`, unless every file of it is as it has to be. Nobody writes there afterwards, not even its
 * owner: a repository's own hooks have their own place.
 */
export async function writeGuard(run: RunProgram, clone: string, rules: Rules): Promise<void> {
	const files = hookFiles(rules);
	const hooks = await hooksIn(run, clone);
	if (await isWritten(run, hooks, files)) return;

	const folders = KINDS.map((kind) => `${hooks}/${kind}`);
	for (const folder of folders) {
		await makeFolder(run, folder);
		await setMode(run, "u+w", folder);
	}
	for (const [name, text] of files) await writeProgram(run, `${hooks}/${name}`, text);
	await setMode(run, "a-w", ...folders);
	await git(run, clone, "config", "--local", "extensions.worktreeConfig", "true");
}

/** Whether each file holds its text, and nobody can write there. */
async function isWritten(run: RunProgram, hooks: string, files: ReadonlyMap<string, string>): Promise<boolean> {
	const paths = [...files.keys()].map((name) => `${hooks}/${name}`);
	const now = await run({ program: "cat", args: ["--", ...paths], timeoutMs: DISK_MS });
	if (now.code !== 0 || now.stdout !== [...files.values()].join("")) return false;
	const open = await run({
		program: "find",
		args: [`${hooks}/`, "-mindepth", "1", "-perm", "-u=w"],
		timeoutMs: DISK_MS,
	});
	return open.code === 0 && open.stdout === "";
}

/** Sets the guard in the folder of a review, which pushes nothing. */
export async function guardReview(run: RunProgram, folder: string): Promise<void> {
	await setGuard(run, folder, `${await hooksIn(run, folder)}/review`);
}

/** Sets the guard in `folder`. `branch`: the one its session may push; `passages`: what no commit of it may repeat. */
export async function guardWork(
	run: RunProgram,
	folder: string,
	{ branch, passages }: { readonly branch: string; readonly passages: readonly string[] },
): Promise<void> {
	await setGuard(run, folder, `${await hooksIn(run, folder)}/work`);
	await git(run, folder, "config", "--worktree", OWN_BRANCH, branch);
	const file = await git(run, folder, "rev-parse", "--path-format=absolute", "--git-path", PASSAGES);
	await writeText(run, file.trim(), linesFor(passages));
}

/**
 * Does `act` while git in `folder` knows the repository's own hooks only, and sets the guard again, however that ends. One
 * that was cut off in the middle left the folder without it: so what is set again doesn't come from the folder's setting.
 */
export async function unguarded<T>(run: RunProgram, folder: string, act: () => Promise<T>): Promise<T> {
	const hooks = await hooksIn(run, folder);
	if (!(await exists(run, hooks))) return act();
	const branch = await settingIn(run, folder, OWN_BRANCH);
	if ((await settingIn(run, folder, HOOKS_PATH)) !== "")
		await git(run, folder, "config", "--worktree", "--unset-all", HOOKS_PATH);
	try {
		return await act();
	} finally {
		await setGuard(run, folder, `${hooks}/${branch === "" ? "review" : "work"}`);
	}
}

async function setGuard(run: RunProgram, folder: string, hooks: string): Promise<void> {
	await git(run, folder, "config", "--worktree", "--replace-all", HOOKS_PATH, hooks);
}

async function hooksIn(run: RunProgram, folder: string): Promise<string> {
	return `${(await git(run, folder, "rev-parse", "--path-format=absolute", "--git-common-dir")).trim()}/factory-hooks`;
}

async function settingIn(run: RunProgram, folder: string, name: string): Promise<string> {
	return (await git(run, folder, "config", "--worktree", "--default", "", "--get", name)).trim();
}

async function setMode(run: RunProgram, mode: string, ...folders: readonly string[]): Promise<void> {
	const { code, stderr } = await run({ program: "chmod", args: [mode, "--", ...folders], timeoutMs: DISK_MS });
	if (code !== 0) throw new Trouble(`The factory's git hooks can't be written: ${stderr.trim().slice(-300)}`);
}
