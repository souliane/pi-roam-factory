// Loaded, with `--require`, into the test runner that `coverage-some.ts` starts and into the process of each of its test
// files. A file that doesn't end by itself after its tests is named in the file `ENDLESS_TO` and ended after
// `ENDLESS_AFTER_MS`, so that what it ran is counted all the same. What a file started and left may still hold its
// output, which the runner reads to its end: after as long again the runner names the file and lets go.

import { ChildProcess } from "node:child_process";
import { subscribe } from "node:diagnostics_channel";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { after, afterEach, beforeEach } from "node:test";
import { clearTimeout, setTimeout } from "node:timers";
import { isMainThread } from "node:worker_threads";

// A test may put timers of its own in their place; these are taken before.
const [start, stop] = [setTimeout, clearTimeout];

const { ENDLESS_TO, ENDLESS_AFTER_MS } = process.env;
const file = process.argv[1] ?? "";
// Not a worker or a program that a test starts.
if (ENDLESS_TO !== undefined && isMainThread) {
	const mostMs = Number(ENDLESS_AFTER_MS);
	// The runner alone is told `--test`; the processes of its files aren't.
	if (process.execArgv.includes("--test")) letGoOfWhatIsHeld(ENDLESS_TO, mostMs);
	else if (/\.test\.tsx?$/.test(file)) watch(ENDLESS_TO, mostMs);
}

/**
 * Watches what this process starts: what has ended and whose output is still held after `mostMs` is named in `to`, by the
 * last argument it got, and let go of. No coverage is counted in the runner, so a test calls this itself.
 */
export function letGoOfWhatIsHeld(to: string, mostMs: number): void {
	subscribe("child_process", (message) => {
		const { process: child }: { readonly process?: unknown } = new Object(message);
		if (!(child instanceof ChildProcess)) return;
		child.once("exit", () => {
			const timer = start(() => {
				// The runner gives the file last.
				appendFileSync(to, `${resolve(child.spawnargs.at(-1) ?? "")}\n`);
				child.stdout?.destroy();
				child.stderr?.destroy();
			}, mostMs).unref();
			// Its process has ended and nothing holds its output any more.
			child.once("close", () => stop(timer));
		});
	});
}

function watch(to: string, mostMs: number): void {
	let isOver = false;
	let timer: NodeJS.Timeout | undefined;
	const wait = () => {
		stop(timer);
		// It holds nothing open itself: a process that can end does.
		timer = start(() => {
			appendFileSync(to, `${file}\n`);
			process.exit(1);
		}, mostMs).unref();
	};
	// This runs once no test is left to run, whatever is still open. A test may come later all the same, behind a wait at
	// the top of its file: it isn't cut off.
	after(() => {
		isOver = true;
		wait();
	});
	beforeEach(() => stop(timer));
	afterEach(() => {
		if (isOver) wait();
	});
}
