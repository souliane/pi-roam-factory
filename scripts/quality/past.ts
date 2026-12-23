// Where a change begins. main is put into one commit now and then: what was pushed before has no past in common with it.

import { spawnSync } from "node:child_process";
import { ROOT } from "./repository.ts";

/** The commit that `base` and `head` both grew from; `null`: there is none, or `base` isn't in this clone. */
export function sharedPast(base: string, head = "HEAD", folder = ROOT): string | null {
	const { status, stdout } = spawnSync("git", ["merge-base", base, head], { cwd: folder, encoding: "utf8" });
	return status === 0 ? stdout.trim() : null;
}

/** What is said then, instead of judging a change. */
export function noPast(base: string): string {
	return `Nothing here grew from ${base.slice(0, 7)}: there is no change to judge, only the whole.`;
}
