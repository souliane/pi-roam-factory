// One change at a time: who waits hears for whom, a turn ends with its process, and one that stands still is ended.

import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test as it } from "node:test";

const TURN = new URL("../turn.ts", import.meta.url).href;
const LONG_MS = 60_000;
let folder = "";
let port = 28_500;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "turn-"));
	await writeFile(
		join(folder, "change.ts"),
		`import { waitForTurn } from ${JSON.stringify(TURN)};
const [folder, what, port, mostMs] = process.argv.slice(2);
await waitForTurn(folder, what, { port: Number(port), mostMs: Number(mostMs) });
console.log("has the turn");
setInterval(() => {}, 1000);
`,
	);
});
after(() => rm(folder, { recursive: true, force: true }));

it("a change waits for the one before, says for whom, and follows once that has ended", async () => {
	port += 1;
	const first = change("first", LONG_MS);
	await says(first.stdout, "has the turn");
	const second = change("second", LONG_MS);
	await says(second.stderr, `waits for first (process ${first.pid})`);
	first.kill("SIGKILL");
	await assert.doesNotReject(says(second.stdout, "has the turn"));
	second.kill("SIGKILL");
});

it("a change that stands still is ended, and the next one gets the turn", async () => {
	port += 1;
	const stuck = change("stuck", LONG_MS);
	const ended = once(stuck, "exit");
	await says(stuck.stdout, "has the turn");
	const next = change("next", 1);
	await says(next.stdout, "has the turn");
	assert.deepEqual(await ended, [null, "SIGKILL"]);
	next.kill("SIGKILL");
});

function change(what: string, mostMs: number): ChildProcess {
	return spawn("node", [join(folder, "change.ts"), folder, what, String(port), String(mostMs)]);
}

/** Waits until it says so; it never does when its process ends first. */
async function says(stream: ChildProcess["stdout"], words: string): Promise<void> {
	let said = "";
	for await (const part of stream?.iterator({ destroyOnReturn: false }) ?? []) {
		said += String(part);
		if (said.includes(words)) return;
	}
	throw new Error(`It never said “${words}”: ${said}`);
}
