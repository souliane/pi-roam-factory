// What git answers about this repository. A whole version is more than the megabyte that Node takes by itself.

import { spawnSync } from "node:child_process";
import { ROOT } from "./repository.ts";

export function git(...args: readonly string[]): string {
	const { status, stdout, stderr } = spawnSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 2 ** 28 });
	if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr}`);
	return stdout;
}
