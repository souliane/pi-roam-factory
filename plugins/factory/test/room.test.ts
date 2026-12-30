// What a machine says about its room, as words or as nothing, and how long it is listened to.
import assert from "node:assert/strict";
import { cpus } from "node:os";
import { describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	epochOf,
	type FolderPath,
	NO_TIME,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { type Agent, foldersFor, holdUps, PAUSE_MS, type Room, roomIn, roomOf, type Waiting } from "../room.ts";
import { startable, waitingAt } from "../schedule.ts";
import type { SessionLine } from "../tables.ts";
import { sessionLine } from "./rows.ts";

/** A machine with 8 processors, loaded just below the line, whose programs waited for a processor all the time. */
const LOAD = "cpus 8\nload-1 6.90\nload-5 6.90\n";
const FREE = `memory 8000000\nmemory-short 0.10\ncpu-short 100.00\n${LOAD}disk 90000000\n`;
const loaded = (one: number, five: number) => LOAD.replace("1 6.90", `1 ${one}`).replace("5 6.90", `5 ${five}`);

it("a machine is full when its memory, its disk or its processors are, and never when it says nothing", (t) => {
	t.assert.snapshot({
		"room, whatever its programs waited for a processor": roomIn(FREE),
		"the load of the last minute at the line": roomIn(FREE.replace(LOAD, loaded(7, 2))),
		"the load of the last five at the line": roomIn(FREE.replace(LOAD, loaded(2, 7))),
		"short of memory": roomIn(FREE.replace("0.10", "25.10")),
		memory: roomIn(FREE.replace("8000000", "900000")),
		disk: roomIn(FREE.replace("90000000", "2100000")),
		"disk before processors": roomIn(FREE.replace("90000000", "2100000").replace(LOAD, loaded(12, 12))),
		"a load without its processors": roomIn(FREE.replace(LOAD, "load-1 99\nload-5 99\n")),
		"Linux that keeps no pressure": roomIn("memory 8000000\ndisk 90000000\n"),
		"a Mac, which tells its disk only": roomIn("disk 90000000"),
		"a Mac with a full disk": roomIn("disk 2100000"),
		nothing: roomIn(""),
		"its share for an agent: memory by processors": roomIn(`memory-total 16000000\nprocessors 8\n${FREE}`),
		"no inodes left": roomIn(`${FREE}inodes 812\n`),
		"inodes enough": roomIn(`${FREE}inodes 40000\n`),
	});
});

it("reads a real machine", async (t) => {
	const env = new NodeExecutionEnv({ cwd: "/" });
	let printed = "";
	const exec = env.exec.bind(env);
	t.mock.method(env, "exec", ((argv, options, own) => {
		const onOutput: NonNullable<typeof options>["onOutput"] = (part, ...rest) => {
			printed += part;
			options?.onOutput?.(part, ...rest);
		};
		return exec(argv, { ...options, onOutput }, own);
	}) as typeof env.exec);

	const said = await roomOf({ env }, "/", context);

	assert.ok(said.kind !== "full" || said.text !== "");
	// What is told has to be found: without the share and the disk, nothing would be weighed against them.
	const told = [(said.share ?? 0) > 0, (said.disk ?? 0) > 0];
	assert.deepEqual(told, [process.platform === "linux", true], JSON.stringify(said));
	// All processors of the machine, whatever this process may use of them, and both loads.
	const lines = printed.split("\n").filter((line) => /^(cpus|load-1|load-5) [0-9.]+$/.test(line));
	const read = lines.map((line) => (line.startsWith("cpus ") ? line : line.split(" ")[0]));
	assert.deepEqual(read, process.platform === "linux" ? [`cpus ${cpus().length}`, "load-1", "load-5"] : [], printed);
});

const NOW = epochOf(60 * 60_000);
const EARLIER = epochOf(NOW - PAUSE_MS);
const NEW = epochOf(NOW - PAUSE_MS + 1);
const made = (since: EpochMs): Agent => ({ since, isMade: true });
const ready = (since: EpochMs): Agent => ({ since, isMade: false });
const free: Room = { kind: "free" };
const untold: Room = { kind: "untold" };
const YOUNG = "the agent before has just begun";
const whyOf = (waiting: Waiting, at = NOW) => holdUps(new Map([["shop", waiting]]), at).get("shop");
/** What a machine with `count` processors says under these two loads. */
const busy = (count: number, one: number, five = one) => roomIn(`cpus ${count}\nload-1 ${one}\nload-5 ${five}\n`);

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

it("one processor stays free, and half of a small machine is used: at that line nobody new begins", () => {
	const isFull = (count: number, one: number, five = one) => busy(count, one, five).kind === "full";
	for (const [count, line] of [
		[1, 0.5],
		[2, 1],
		[3, 2],
		[4, 3],
		[8, 7],
		[64, 63],
	] as const) {
		const below = line - 0.01;
		assert.deepEqual(
			[isFull(count, below), isFull(count, line, below), isFull(count, below, line)],
			[false, true, true],
			`${count} processors`,
		);
	}
});

it("the load holds the next one up however long, and never the first one, or a neighbour could stop all work", () => {
	const later = epochOf(NOW + 60 * 60_000);
	for (const room of [busy(8, 7, 2), busy(8, 2, 7)])
		for (const at of [NOW, later]) {
			assert.equal(
				whyOf({ room, agents: [made(EARLIER)] }, at),
				"load over 7 on 8 processors, 1 agent at work there",
			);
			assert.equal(whyOf({ room, agents: [] }, at), undefined);
		}
	const two = { room: busy(1, 3), agents: [made(EARLIER), ready(NEW)] };
	assert.equal(whyOf(two), "load over 2 on 1 processor, 2 agents at work there");
	assert.equal(whyOf({ room: busy(8, 6.9), agents: [made(EARLIER)] }), undefined);
});

it("short memory and a full disk hold the first one up, too, however busy the processors are", () => {
	const room = roomIn("memory 900000\ncpus 8\nload-1 12\nload-5 12\n");
	assert.equal(whyOf({ room, agents: [] }), "0.9 GB of memory free");
});

/**
 * The waiting line's texts, a new one each time it changes, from looks 5 s apart: each `[programs, seconds]` runs after
 * the one before, and the two loads are averaged as Linux does it.
 */
function linesOf(count: number, ...phases: (readonly [running: number, seconds: number])[]): string[] {
	const lines: string[] = [];
	let one = 0;
	let five = 0;
	for (const [running, seconds] of phases)
		for (let at = 0; at < seconds; at += 5) {
			one += (running - one) * (1 - Math.exp(-5 / 60));
			five += (running - five) * (1 - Math.exp(-5 / 300));
			const why = whyOf({ room: busy(count, one, five), agents: [made(EARLIER)] });
			if (why !== undefined && why !== lines.at(-1)) lines.push(why);
		}
	return lines;
}

it("the line of the Board says what the load is over, and holds still while the load moves", () => {
	const over = (figure: number, count = 8) =>
		`load over ${figure} on ${count} processor${count === 1 ? "" : "s"}, 1 agent at work there`;
	const said = (one: number, five: number) => whyOf({ room: busy(8, one, five), agents: [made(EARLIER)] });
	assert.deepEqual([said(19.2, 11.62), said(3.1, 12.31)], [over(7), over(7)], "five minutes over the line");
	assert.deepEqual([said(8.4, 2), said(19.2, 6.9)], [over(7), over(7)], "the last minute alone");
	// A burst and its end, while the load of five minutes stays below the line.
	assert.deepEqual(linesOf(8, [40, 45], [0, 180]), [over(7)]);
	assert.deepEqual(linesOf(8, [14, 90], [0, 180]), [over(7)]);
	assert.deepEqual(linesOf(64, [150, 45], [0, 180]), [over(63, 64)]);
	assert.deepEqual(linesOf(1, [4, 30], [0, 180]), [over(0.5, 1)]);
	assert.deepEqual(linesOf(2, [6, 40], [0, 180]), [over(1, 2)]);
	// That of five minutes comes over the line, too: the figure doesn't fall while the load rises.
	assert.deepEqual(linesOf(8, [40, 90]), [over(7)]);
	// Long and far over the line: a new text only where the load has doubled or halved.
	assert.deepEqual(
		linesOf(8, [40, 600], [0, 900]),
		[7, 14, 28, 14, 7].map((figure) => over(figure)),
	);
});

describe("a machine that others keep busy", () => {
	const factories = ["t1", "t2", "t3"].map((id) => ids.thing(id, FactoryKind));
	const [first, second, third] = factories as [FactoryId, FactoryId, FactoryId];
	const location = { machine: "m1" as MachineId, folder: "/srv" as FolderPath };
	const places = factories.map((factory) => ({ factory, location, pausedUntil: NO_TIME }));
	const loops = factories.flatMap((factory) =>
		["code", "review", "ship"].map((loop) => ({ factory, loop, on: true })),
	);
	/** The oldest is new work, then a review in another factory, then a repair in a third one. */
	const rows = [
		sessionLine({ run: "r1", key: "acme/shop#1", factory: first, task: "code" }),
		sessionLine({ run: "r2", key: "acme/shop#2", factory: second, task: "review" }),
		sessionLine({ run: "r3", key: "acme/shop#3", factory: third, task: "ship" }),
	];
	/** A session of the second factory at work there, or one that waits for a person's answer. */
	const theirs = (asking: boolean) =>
		sessionLine({ factory: second, session: "s1" as SessionId, machine: location.machine, asking });
	const starts = (queued = rows, others: SessionLine[] = [], room = busy(8, 9)) => {
		const rooms = new Map(factories.map((factory) => [factory, room]));
		const full = holdUps(waitingAt(rooms, places, others, NOW), NOW);
		const given = { full, held: new Map(), turns: new Map(), now: NOW };
		return startable(queued, others, places, loops, given);
	};
	const runs = (...given: Parameters<typeof starts>) => starts(...given).now.map(({ run }) => run);

	it("has one start where no agent of any factory works there, one that waits for a person not counted", () => {
		assert.deepEqual([runs(), runs(rows, [theirs(true)])], [["r3"], ["r3"]]);
		const { now, later } = starts(rows, [theirs(false)]);
		assert.deepEqual(now, []);
		assert.deepEqual(
			later.map(({ busy: why }) => why),
			Array.from({ length: 3 }, () => "load over 7 on 8 processors, 1 agent at work there"),
		);
	});

	it("gives that one place to repairs before reviews, and to both before new work that waited longer", () => {
		assert.deepEqual([runs(rows), runs(rows.slice(0, 2)), runs(rows.slice(0, 1))], [["r3"], ["r2"], ["r1"]]);
	});

	it("gets not even one where the disk is full", () => {
		assert.deepEqual(runs(rows, [], roomIn("memory 8000000\ndisk 2100000\n")), []);
	});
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
	while (agents.length < 40 && whyOf({ room, agents }) === undefined) agents = [...agents, made(EARLIER)];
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

it("a large machine that has the room gets more than ten", () => {
	const large = `memory-total ${256 * GB}\nmemory ${200 * GB}\nprocessors 64\ncpus 64\nload-1 1\nload-5 1\n`;
	assert.equal(starting(roomIn(large)), 40);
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
