// One change is judged at a time: the gate has one folder. Who has the turn holds a port of this machine, which the
// system frees with the process, however it ends. A file beside it says who that is, for those who wait.

import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

/** `mostMs`: longer than any change takes, the packages new and the machine busy. Such a holder stands still. */
const USUAL = { port: 28_417, mostMs: 15 * 60_000 };
const LOOK_MS = 500;
const SAY_MS = 30_000;

/** `script`: what the process runs, since its number may belong to another program by now. */
type Holder = { readonly pid: number; readonly script: string; readonly since: number; readonly what: string };

/** Waits until this process has the turn, and says for whom it waits. It keeps the turn until it ends. */
export async function waitForTurn(folder: string, what: string, { port, mostMs } = USUAL): Promise<void> {
	const file = join(folder, "turn.json");
	await mkdir(folder, { recursive: true });
	for (let saidAt = 0; !(await take(port)); await setTimeout(LOOK_MS)) {
		const holder = await holderIn(file);
		if (Date.now() - saidAt >= SAY_MS) {
			console.error(`gate: waits for ${holder === null ? "another change" : inWords(holder)}`);
			saidAt = Date.now();
		}
		if (holder !== null && Date.now() - holder.since > mostMs) await end(holder);
	}
	const mine: Holder = { pid: process.pid, script: process.argv[1] ?? "", since: Date.now(), what };
	await writeFile(file, JSON.stringify(mine));
}

function inWords({ pid, since, what }: Holder): string {
	return `${what} (process ${pid}), at it since ${new Date(since).toLocaleTimeString("en-GB")}`;
}

/** `false`: another process has it. */
async function take(port: number): Promise<boolean> {
	const server = createServer();
	server.listen({ port, host: "127.0.0.1", exclusive: true });
	try {
		await once(server, "listening");
	} catch (error) {
		// biome-ignore lint/plugin: an error of Node has a code only sometimes
		if (error instanceof Error && "code" in error && error.code === "EADDRINUSE") return false;
		throw error;
	}
	server.unref();
	return true;
}

/** `null`: nobody wrote it yet. */
async function holderIn(file: string): Promise<Holder | null> {
	// biome-ignore lint/plugin: missing or half written, it is only a name to show; the port is what counts
	try {
		const holder: Holder = JSON.parse(await readFile(file, "utf8"));
		return holder;
	} catch {
		return null;
	}
}

/** Ends a gate that stands still. What it judged stays out; whoever wanted it asks again. */
async function end(holder: Holder): Promise<void> {
	if (!(await isRunning(holder))) return;
	console.error(`gate: ended ${inWords(holder)}: it stood still`);
	// What it started goes first: it writes into the folder the next one uses.
	spawnSync("pkill", ["-KILL", "-P", String(holder.pid)]);
	spawnSync("kill", ["-KILL", String(holder.pid)]);
}

async function isRunning({ pid, script }: Holder): Promise<boolean> {
	// biome-ignore lint/plugin: no such process, or no /proc on this system: then nothing is ended
	try {
		return (await readFile(`/proc/${pid}/cmdline`, "utf8")).includes(script);
	} catch {
		return false;
	}
}
