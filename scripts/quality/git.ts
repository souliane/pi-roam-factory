// What git answers about this repository. A whole version is more than the megabyte that Node takes by itself.

import { spawnSync } from "node:child_process";
import { ROOT } from "./repository.ts";

export function git(...args: readonly string[]): string {
	return gitIn(ROOT, args);
}

/**
 * What changed, as `addedLines` reads it: the lines that were added and no others, under their own names and numbers,
 * whatever this person's git is set to show. `range`: what `git diff` compares.
 */
export function diffIn(folder: string, range: readonly string[], env: Readonly<Record<string, string>> = {}): string {
	const plain = ["--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/"];
	const added = ["--unified=0", "--inter-hunk-context=0", "--find-renames"];
	// `GIT_DIFF_OPTS` would win over `--unified`.
	return gitIn(folder, ["diff", ...plain, ...added, ...range], { ...env, GIT_DIFF_OPTS: "" });
}

/** The same about the repository in `folder`, with more in its environment. */
export function gitIn(folder: string, args: readonly string[], env: Readonly<Record<string, string>> = {}): string {
	const options = { cwd: folder, encoding: "utf8", maxBuffer: 2 ** 28, env: { ...process.env, ...env } } as const;
	const { status, stdout, stderr } = spawnSync("git", args, options);
	if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr}`);
	return stdout;
}
