// How a machine fills with agents, on a real server: the agents are played by the scripted model and each runs a program
// that holds memory. The machine's size is made up, what the programs use of it is what they say they use.

import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import type { SetUp } from "../engine/provision.ts";
import { PAUSE_MS, roomIn } from "../room.ts";
import { type BoardLine, issue, issues, nothing, SHOP, start, startThatAsks, World } from "./kit.ts";

/** What each agent's program holds beside what Node takes for itself. */
const HELD = 100 * 1024 * 1024;

/** What one agent may come to need on this machine, which has 8 processors and eight times as much memory. */
const SHARE = 200 * 1024 * 1024;

/** Room for the machine's rest, two shares and one program: not for a third share beside two programs. */
const MEMORY = 1024 ** 3 + 650 * 1024 * 1024;

/** Writes down what it uses, under its own number, and stays until it is killed, or a little longer than the test. */
const PROGRAM = `
const { writeFileSync, renameSync } = require("node:fs");
const [folder] = process.argv.slice(1);
const held = Buffer.alloc(${HELD}, 1);
writeFileSync(folder + "/." + process.pid, String(process.memoryUsage().rss));
renameSync(folder + "/." + process.pid, folder + "/" + process.pid);
setInterval(() => held[0], 1000);
setTimeout(() => process.exit(), 100_000);
`;

let world: World;
let used: string;
beforeEach(async () => {
	world = await World.open();
	used = join(world.root, "used");
	mkdirSync(used);
});
afterEach(async () => {
	for (const pid of running()) process.kill(pid);
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

function isAlive(pid: number): boolean {
	// That it throws is the answer: there is no such program.
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
}

/** The programs of the agents that hold memory now, the first one first. */
function running(): number[] {
	const files = readdirSync(used).filter((name) => !name.startsWith("."));
	return files.map(Number).filter(isAlive);
}

/** What the machine says, measured: what is left of its memory beside what the programs hold. */
function measured() {
	const taken = running().reduce((sum, pid) => sum + Number(readFileSync(join(used, String(pid)), "utf8")), 0);
	const free = Math.floor((MEMORY - taken) / 1024);
	return roomIn(`memory-total ${(8 * SHARE) / 1024}\nmemory ${free}\nprocessors 8\ndisk 90000000\n`);
}

/** Waits until `count` programs hold memory. */
async function holding(count: number): Promise<void> {
	await comes(`${count} programs that hold memory`, () => running().length === count);
}

/** A factory with three issues to build, whose agents each start the program and stay at it. */
async function threeWishes(): Promise<FactoryId> {
	const command = `'${process.execPath}' -e '${PROGRAM}' '${used}'`;
	const factory = await world.factory([{ tool: "bash", input: { command } }, "Done."]);
	const items = issues(7, 8, 9);
	const actions = items.map((item) => start(item, { folder: world.clones }));
	world.says({ answer: { ...nothing, items, actions } }, { answer: { ...nothing, items } });
	await world.only(factory, "code");
	return factory;
}

/** The Board once `made` of the three have their session and the others say `why` they wait. */
function filled(factory: FactoryId, made: number, why: RegExp): Promise<readonly BoardLine[]> {
	const isSo = (rows: readonly BoardLine[]) =>
		rows.filter(({ building }) => building !== null).length === made &&
		rows.filter(({ waits, busy }) => waits === "busy" && why.test(busy ?? "")).length === 3 - made;
	return world.board(factory, `${made} at work, the others say ${why}`, isSo);
}

const YOUNG = /^the agent before has just begun$/;

it("fills an empty machine one by one, and no further than its free memory reaches for the shares", async () => {
	world.engine.machineRoom = measured;
	const factory = await threeWishes();

	await filled(factory, 1, YOUNG);
	await holding(1);
	// Nothing but the pause holds the second one back now: the store looks every 5 seconds at least.
	await pause(6000);
	assert.equal(await world.made(), 1);

	world.pass(PAUSE_MS);
	await filled(factory, 2, YOUNG);
	await holding(2);

	world.pass(PAUSE_MS);
	await filled(factory, 2, /^1\.\d GB of memory free, one more agent needs 1\.6 GB$/);
	assert.equal(await world.made(), 2);

	// Its program ends, and with it the first agent's work: what it held is free again.
	process.kill(running()[0]!);
	await world.board(factory, "the third", (rows) => rows.every(({ building }) => building !== null));
	assert.equal(await world.made(), 3);
});

it("has two agents at work on a machine that says nothing about its memory, and says why no third", async () => {
	world.engine.machineRoom = { kind: "untold" };
	const factory = await threeWishes();

	await filled(factory, 1, YOUNG);
	await holding(1);
	world.pass(PAUSE_MS);
	await filled(factory, 2, YOUNG);
	await holding(2);
	world.pass(PAUSE_MS);

	await filled(factory, 2, /^it doesn't say how much memory is free, so 2 agents work there at most$/);
	assert.equal(await world.made(), 2);
});

it("has one agent at work on a machine that others keep busy, and says why no second", async () => {
	world.engine.machineRoom = roomIn("memory 8000000\ncpus 8\nload-1 19.2\nload-5 12.31\ndisk 90000000\n");
	const factory = await threeWishes();

	await filled(factory, 1, /^load over 7 on 8 processors, 1 agent at work there$/);
	await holding(1);
	world.pass(60 * 60_000);
	await pause(6000);

	assert.equal(await world.made(), 1);
});

it("starts a review beside a build whose setup runs for ten minutes", async () => {
	let finish = () => {};
	const long = new Promise<SetUp>((resolve) => {
		finish = () => resolve({ kind: "none" });
	});
	const folders = { build: `${world.clones}/7`, review: `${world.clones}/12/tree` };
	for (const folder of Object.values(folders)) mkdirSync(folder, { recursive: true });
	world.engine.setup = async (folder) => (folder === folders.build ? long : { kind: "none" });
	const [build] = issues(7);
	const review = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "reviewing", branch: null });
	const items = [build!, review];
	const builds = [start(build!, { folder: folders.build })];
	const reviews = [start(review, { task: "review", folder: folders.review })];
	world.says(
		{ answer: { ...nothing, items: [build!], actions: builds } },
		{ answer: { ...nothing, items, actions: reviews } },
		{ answer: { ...nothing, items } },
	);
	const factory = await world.factory(["Done."]);
	await world.only(factory, "code");
	await world.board(factory, "the build", (rows) => rows.length === 1);
	await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on: true }, ctx));
	const lineOf = (rows: readonly BoardLine[]) => rows.find(({ number }) => number === 12);
	await world.board(factory, "the review waits", (rows) => YOUNG.test(lineOf(rows)?.busy ?? ""));
	assert.equal(await world.made(), 0);

	world.pass(10 * 60_000);

	await world.board(factory, "the review beside the setup", (rows) => (lineOf(rows)?.review ?? null) !== null);
	assert.equal(await world.made(), 1);
	finish();
	await world.board(factory, "the build, too", (rows) => rows.some(({ building }) => building !== null));
});

it("tells the engine which agents wait for a person, and how many folders the disk has room for", async () => {
	world.engine.machineRoom = { kind: "free", disk: 6 * 1024 * 1024 };
	const code = 'return await tools.souliane__inbox__questions__ask({ question: "Which one?" });';
	const factory = await world.factory([{ tool: "codemode", input: { code } }, "Done."]);
	const [build] = issues(7);
	const review = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "reviewing", branch: null });
	const items = [build!, review];
	const folder = `${world.clones}/12/tree`;
	mkdirSync(folder, { recursive: true });
	// Reviewing is off, so the review only waits, however much room there is.
	const actions = [startThatAsks(build!, { folder: world.clones }), start(review, { task: "review", folder })];
	world.says({ answer: { ...nothing, items, actions } }, { answer: { ...nothing, items } });
	await world.only(factory, "code");
	const isSo = (rows: readonly BoardLine[]) =>
		["answer", "off"].every((waits) => rows.some((row) => row.waits === waits));
	await world.board(factory, "the question, and the review that is off", isSo);

	await world.ran(factory, "code");

	const { input } = world.asked().at(-1)!;
	assert.deepEqual(
		[input.working, input.asking, input.folders],
		[[`${SHOP}#7`], [`${SHOP}#7`], { most: 3, why: "6.0 GB of disk free" }],
		"the one that asks has no folder left to fill, and the one that is off starts no time soon",
	);
});
