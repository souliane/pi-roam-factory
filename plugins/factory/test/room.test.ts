// What a machine says about its room, as words or as nothing, and how long it is listened to.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs, epochOf, NO_TIME } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import {
	type Agent,
	type Full,
	foldersFor,
	holdUps,
	PAUSE_MS,
	Patience,
	type Room,
	roomIn,
	roomOf,
	type Waiting,
} from "../room.ts";

const FREE = "memory 8000000\nmemory-short 0.10\ncpu-short 12.50\ndisk 90000000\n";

it("a machine is full when its memory, its disk or its processors are, and never when it says nothing", (t) => {
	t.assert.snapshot({
		room: roomIn(FREE),
		"exactly at the limit": roomIn(FREE.replace("12.50", "60.00")),
		processors: roomIn(FREE.replace("12.50", "81.00")),
		"short of memory": roomIn(FREE.replace("0.10", "25.10")),
		memory: roomIn(FREE.replace("8000000", "900000")),
		disk: roomIn(FREE.replace("90000000", "2100000")),
		"disk before processors": roomIn(FREE.replace("90000000", "2100000").replace("12.50", "81.00")),
		"Linux that keeps no pressure": roomIn("memory 8000000\ndisk 90000000\n"),
		"a Mac, which tells its disk only": roomIn("disk 90000000"),
		"a Mac with a full disk": roomIn("disk 2100000"),
		nothing: roomIn(""),
		"its share for an agent: memory by processors": roomIn(`memory-total 16000000\nprocessors 8\n${FREE}`),
		"no inodes left": roomIn(`${FREE}inodes 812\n`),
		"inodes enough": roomIn(`${FREE}inodes 40000\n`),
	});
});

it("reads a real machine", async () => {
	const said = await roomOf({ env: new NodeExecutionEnv({ cwd: "/" }) }, "/", context);
	assert.ok(said.kind !== "full" || said.text !== "");
	// What is told has to be found: without the share and the disk, nothing would be weighed against them.
	const told = [(said.share ?? 0) > 0, (said.disk ?? 0) > 0];
	assert.deepEqual(told, [process.platform === "linux", true], JSON.stringify(said));
});

it("processors hold a session up for ten minutes at most, memory and disk as long as they are full", () => {
	const minute = (count: number): EpochMs => epochOf(count * 60_000);
	const full = (of: Full["of"]) => new Map([["shop", { of, text: of }]]);
	const patience = new Patience();
	const held = (of: Full["of"], at: number) => [...patience.held(full(of), minute(at)).values()];
	assert.deepEqual(
		[held("processors", 0), held("processors", 9), held("processors", 10)],
		[["processors"], ["processors"], []],
	);
	assert.deepEqual([held("disk", 11), held("disk", 60)], [["disk"], ["disk"]]);
	assert.deepEqual(held("processors", 61), ["processors"], "its ten minutes begin again");
	assert.equal(patience.held(new Map(), minute(62)).size, 0);
	assert.deepEqual(held("processors", 72), ["processors"], "nobody waited meanwhile");
});

const NOW = epochOf(60 * 60_000);
const EARLIER = epochOf(NOW - PAUSE_MS);
const NEW = epochOf(NOW - PAUSE_MS + 1);
const made = (since: EpochMs): Agent => ({ since, isMade: true });
const ready = (since: EpochMs): Agent => ({ since, isMade: false });
const free: Room = { kind: "free" };
const untold: Room = { kind: "untold" };
const short: Room = { kind: "full", of: "processors", text: "short of processors 80 % of the time" };
const YOUNG = "the agent before has just begun";
const whyOf = (waiting: Waiting, patience = new Patience(), at = NOW) =>
	holdUps(new Map([["shop", waiting]]), patience, at).get("shop");

it("a machine gets its next agent half a minute after the one before", () => {
	assert.equal(whyOf({ room: free, agents: [] }), undefined, "an empty one");
	assert.equal(whyOf({ room: free, agents: [made(EARLIER)] }), undefined, "exactly half a minute old");
	assert.equal(whyOf({ room: free, agents: [made(EARLIER), made(NEW)] }), YOUNG);
	assert.equal(whyOf({ room: free, agents: [ready(NEW)] }), YOUNG, "its setup has only just begun");
	assert.equal(whyOf({ room: free, agents: [ready(EARLIER)] }), undefined, "a long setup holds up nobody");
	assert.equal(whyOf({ room: free, agents: [made(NO_TIME)] }), undefined, "made before the update");
});

it("a machine that doesn't say how much memory is free gets two agents", () => {
	assert.equal(whyOf({ room: untold, agents: [] }), undefined);
	assert.equal(whyOf({ room: untold, agents: [made(EARLIER)] }), undefined);
	assert.equal(whyOf({ room: untold, agents: [made(NEW)] }), YOUNG, "one after the other, too");
	assert.equal(
		whyOf({ room: untold, agents: [made(EARLIER), made(EARLIER)] }),
		"it doesn't say how much memory is free, so 2 agents work there at most",
	);
	assert.equal(whyOf({ room: free, agents: [made(EARLIER), made(EARLIER)] }), undefined);
});

it("processors that our own agents keep busy hold the next one up however long, a full machine says so first", () => {
	const patience = new Patience();
	const later = epochOf(NOW + 60 * 60_000);
	for (const at of [NOW, later])
		assert.equal(whyOf({ room: short, agents: [made(NEW)] }, patience, at), "short of processors 80 % of the time");
	// Once the last of ours is gone, others keep it busy, and its ten minutes begin.
	const alone = (at: number) => whyOf({ room: short, agents: [] }, patience, epochOf(at));
	assert.equal(alone(later), "short of processors 80 % of the time");
	assert.equal(alone(later + 10 * 60_000), undefined);
});

const GB = 1024 * 1024;

/** A machine with 16 GB and 8 processors, so that the share of an agent is 2 GB. */
const machine = (memory: number, disk = 90, inodes = 1_000_000): Room =>
	roomIn(`memory-total ${16 * GB}\nmemory ${memory * GB}\nprocessors 8\ndisk ${disk * GB}\ninodes ${inodes}\n`);

/** `count` agents that have long had their session, and whose folders are filled. */
const settled = (count: number): Agent[] => Array.from({ length: count }, () => made(NO_TIME));

/** How many agents that only read, and so leave the figures as they are, start on a machine that says `room`. */
function starting(room: Room): number {
	let agents: Agent[] = [];
	while (agents.length < 10 && whyOf({ room, agents }) === undefined) agents = [...agents, made(EARLIER)];
	return agents.length;
}

it("what has to be free grows with the agents at work, by a share of memory for each and for the new one", () => {
	assert.equal(
		whyOf({ room: machine(1.5), agents: settled(8) }),
		"1.5 GB of memory free, one more agent needs 19.0 GB",
	);
	assert.equal(whyOf({ room: machine(1.5), agents: [] }), undefined, "an empty one needs the machine's rest alone");
	assert.equal(starting(machine(9)), 4, "room for four: the rest and four shares");
});

it("agents that begin half a minute apart get no more memory than one that has long been there", () => {
	const room = machine(9);
	const begun = (count: number) => Array.from({ length: count }, (_, at) => made(epochOf(NOW - (at + 1) * PAUSE_MS)));
	assert.equal(whyOf({ room, agents: begun(3) }), undefined);
	assert.equal(whyOf({ room, agents: begun(4) }), "9.0 GB of memory free, one more agent needs 11.0 GB");
});

it("a share is 2 GB at most, however much memory a machine has for each processor", () => {
	const large = (memory: number) => roomIn(`memory-total ${31 * GB}\nmemory ${memory * GB}\nprocessors 8\n`);
	assert.deepEqual([starting(large(16)), starting(large(8))], [7, 3]);
	assert.equal(whyOf({ room: large(1.5), agents: settled(8) }), "1.5 GB of memory free, one more agent needs 19.0 GB");
});

it("each folder that is still to be filled needs its room on the disk", () => {
	const minutes = (count: number) => epochOf(NOW - count * 60_000);
	const begun = [2, 3, 4, 5, 6].map((ago) => made(minutes(ago)));
	assert.equal(whyOf({ room: machine(15, 3.1), agents: begun }), "3.1 GB of disk free, one more agent needs 9.0 GB");
	const inSetup = Array.from({ length: 5 }, () => ready(minutes(19)));
	assert.equal(whyOf({ room: machine(15, 8.5), agents: inSetup }), "8.5 GB of disk free, one more agent needs 9.0 GB");
	assert.equal(whyOf({ room: machine(15, 4), agents: settled(5) }), undefined, "theirs are filled");
});

it("no folder is made that the disk has no room for, and a full one gets none", () => {
	const most = (room: Room, unfilled = 0, isAlone = unfilled === 0) => foldersFor(room, { unfilled, isAlone })?.most;
	// Five starts within a minute with 6 GB of disk: three folders are made.
	assert.equal(most(machine(15, 6)), 3);
	assert.equal(most(machine(15, 6), 2), 1);
	assert.equal(most(machine(15, 6), 5), 0);
	assert.equal(most(machine(15, 3.5)), 1, "where nothing of ours is, a small disk that isn't full gets one");
	assert.equal(most(machine(15, 3.5), 0, false), 0);
	assert.deepEqual(foldersFor(machine(15, 2), { unfilled: 0, isAlone: true }), {
		most: 0,
		why: "2.0 GB of disk free",
	});
	assert.deepEqual(foldersFor(machine(15, 90, 0), { unfilled: 0, isAlone: true }), {
		most: 0,
		why: "0 inodes free on its disk",
	});
	assert.equal(foldersFor(untold, { unfilled: 0, isAlone: true }), undefined, "a machine that doesn't say");
});
