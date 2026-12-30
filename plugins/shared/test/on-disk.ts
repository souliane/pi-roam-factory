// Gives a test file a temporary folder of its own on the disk, for what Pi's test server and browser make there, too: /tmp
// may lie in memory, and a run that is killed leaves all of it behind. So the next one deletes what no process holds any
// more.

import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// A Chromium from a snap can't write to /var/tmp, but in the checkout. Everywhere else that would be too long: a socket's
// path may have 108 bytes.
const RUNS = process.env.CHROMIUM_BIN?.startsWith("/snap/")
	? fileURLToPath(new URL("../../../.test-runs/", import.meta.url))
	: `/var/tmp/factory-tests-${userInfo().uid}`;

const own = join(RUNS, String(process.pid));
mkdirSync(own, { recursive: true });
for (const pid of readdirSync(RUNS)) if (!isThere(Number(pid))) remove(join(RUNS, pid));
process.env.TMPDIR = own;
process.once("exit", () => remove(own));

function isThere(pid: number): boolean {
	try {
		return process.kill(pid, 0);
	} catch (error) {
		// Else it is somebody else's.
		return !(error instanceof Error && "code" in error && error.code === "ESRCH");
	}
}

function remove(folder: string): void {
	// `force` deletes nothing out of a folder that can't be written to, as the sets of skills and the git hooks of a test
	// are. `chmod -R` goes through no link.
	spawnSync("chmod", ["-R", "u+w", folder]);
	rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
