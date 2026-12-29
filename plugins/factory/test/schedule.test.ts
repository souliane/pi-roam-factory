// When what runs: which loops are due, which waiting sessions find a place, when a loop runs next.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type EpochMs, epochOf, epochPlus, type FolderPath, NO_TIME, type SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { FactoryKind } from "../contract.ts";
import {
	type AtWork,
	dueLoops,
	Looks,
	leaderOf,
	loopKey,
	type Mending,
	nextRun,
	placeKey,
	startable,
	TICKS_MAX,
	underWayFor,
	waitingAt,
	wantsAnotherCheck,
	withNews,
} from "../schedule.ts";
import type { LoopRunLine, RepositoryLine } from "../tables.ts";
import { repositoryLine, sessionLine } from "./rows.ts";

const factory = ids.thing("t1", FactoryKind);
const NOW = epochOf(1_000_000);

function run(change: Partial<LoopRunLine>): LoopRunLine {
	return {
		factory,
		name: "acme/shop",
		repository: "acme/shop",
		loop: "code",
		running: false,
		wanted: "",
		nextRunAt: NO_TIME,
		lastRunAt: NO_TIME,
		failures: 0,
		did: [],
		failure: null,
		...change,
	};
}

const waiting = sessionLine;

const at = (ms: number): EpochMs => epochOf(ms);
const names = (runs: readonly LoopRunLine[]) => dueLoops(runs, NOW).map(({ name, loop }) => `${name} ${loop}`);

describe("the loops that are due", () => {
	it("are those whose time has come, never one that is off", () => {
		assert.deepEqual(
			names([run({}), run({ loop: "review", nextRunAt: NOW }), run({ loop: "ship", nextRunAt: at(1_000_001) })]),
			["acme/shop review"],
		);
	});

	it("run one at a time in a repository, one that was asked for first", () => {
		const runs = [run({ nextRunAt: at(5) }), run({ loop: "review", wanted: "told" })];
		assert.deepEqual(names(runs), ["acme/shop review"]);
		assert.deepEqual(names([run({ running: true, wanted: "told" }), run({ loop: "review", wanted: "told" })]), []);
	});

	it("know whether a person ran them by hand", () => {
		const chosen = (["hand", "told", ""] as const).map((wanted) =>
			dueLoops([run({ wanted, nextRunAt: at(5) })], NOW),
		);
		assert.deepEqual(
			chosen.map(([due]) => due!.byHand),
			[true, false, false],
		);
	});

	it("are at most TICKS_MAX over all repositories, the longest due first", () => {
		const many = [4, 3, 2, 1].map((ms) => run({ name: `acme/${ms}`, nextRunAt: at(ms) }));
		assert.deepEqual(names(many), ["acme/1 code", "acme/2 code", "acme/3 code"]);
		assert.equal(names([...many, run({ name: "acme/9", running: true })]).length, TICKS_MAX - 1);
	});

	it("wait, where work moved, for their time and no longer", () => {
		const soon = (ms: number) => [run({ wanted: "soon", nextRunAt: at(ms) })];
		assert.deepEqual([dueLoops(soon(1_000_001), NOW), dueLoops(soon(1_000_000), NOW, 0).length], [[], 1]);
		assert.deepEqual(dueLoops([run({ wanted: "soon" })], NOW), [], "one that is off has no time");
	});

	it("keep to the spare looks for what only the time or GitHub asks, never for what Factory knows by itself", () => {
		const rows = [
			run({ name: "acme/1", nextRunAt: at(1) }),
			run({ name: "acme/2", nextRunAt: at(2) }),
			run({ name: "acme/3", nextRunAt: at(3), wanted: "told" }),
		];
		const chosen = (spare: number) => dueLoops(rows, NOW, spare).map(({ name }) => name);
		assert.deepEqual(chosen(0), ["acme/3"]);
		assert.deepEqual(chosen(1), ["acme/3", "acme/1"]);
		assert.deepEqual(chosen(2), ["acme/3", "acme/1", "acme/2"]);
	});
});

describe("the looks nobody asked for", () => {
	const SECOND = 1000;

	it("are 30 that are saved up, then one every 18 seconds", () => {
		const looks = new Looks();
		assert.equal(looks.spare(NOW), 30);
		looks.take(30, NOW);
		const spare = [0, 17, 18, 36, 540, 5400].map((seconds) => looks.spare(epochPlus(NOW, seconds * SECOND)));
		assert.deepEqual(spare, [0, 0, 1, 2, 30, 30]);
	});

	it("are fewer after looks that were asked for, which are owed, but no more than can be saved up", () => {
		const looks = new Looks();
		looks.take(2, NOW);
		assert.equal(looks.spare(NOW), 28);
		looks.take(29, NOW);
		assert.deepEqual([looks.spare(epochPlus(NOW, 18 * SECOND)), looks.spare(epochPlus(NOW, 36 * SECOND))], [0, 1]);
		looks.take(500, NOW);
		const spare = [30, 31].map((after) => looks.spare(epochPlus(NOW, after * 18 * SECOND)));
		assert.deepEqual(spare, [0, 1]);
	});

	it("are one every 3 minutes while little is left of the allowance, until past the next glance", () => {
		const looks = new Looks();
		const spare = (seconds: number) => looks.spare(epochPlus(NOW, seconds * SECOND));
		assert.equal(looks.holdBack(NOW), epochPlus(NOW, 300 * SECOND));
		assert.equal(spare(0), 1, "none is saved up");
		looks.take(1, NOW);
		assert.deepEqual([179, 180].map(spare), [0, 1]);
		assert.deepEqual(
			[0, 359, 360].map((seconds) => looks.isHeld(epochPlus(NOW, seconds * SECOND))),
			[true, true, false],
		);
		assert.equal(new Looks().isHeld(NOW), false);
		looks.take(1, epochPlus(NOW, 180 * SECOND));
		// The next glance comes after 300 seconds, and may still say so.
		assert.deepEqual([330, 359, 360].map(spare), [0, 0, 30]);
	});
});

describe("the loops GitHub has news for", () => {
	const later = at(2_000_000);
	const resting = run({ nextRunAt: later, lastRunAt: at(1) });
	const seen = new Map([["acme/shop", { code: ["#7"], review: [], ship: [], unlabelled: 0 }]]);
	const shown = new Map([[loopKey(resting), ["#7"]]]);
	const news = (change: Partial<LoopRunLine>, before: ReadonlyMap<string, unknown> = new Map()) =>
		withNews([{ ...resting, ...change }], seen, before, NOW).length;

	it("are those it shows something else than at their last look, or that haven't looked since the start", () => {
		assert.deepEqual([news({}, shown), news({}, new Map([[loopKey(resting), ["#6"]]])), news({})], [0, 1, 1]);
	});

	it("are none that look now, pause after a failure, are due anyway, are off, or whose repository it can't see", () => {
		const not: Partial<LoopRunLine>[] = [
			{ running: true },
			{ failures: 1 },
			{ nextRunAt: NOW },
			{ nextRunAt: NO_TIME },
			{ repository: "acme/gone" },
			{ loop: "digest" },
		];
		assert.deepEqual(
			not.map((change) => news(change)),
			[0, 0, 0, 0, 0, 0],
		);
		assert.equal(
			news({ failure: { text: "Sign in.", at: NOW, retry: false } }),
			1,
			"one that only a person can help",
		);
	});
});

/** A factory whose sessions work on `machine`. */
const on = (machine: string, id: typeof factory = factory, pausedUntil = NO_TIME) => ({
	factory: id,
	location: { machine: machine as MachineId, folder: "/srv" as FolderPath },
	pausedUntil,
});

/** A session that works at `acme/shop#number`. */
const working = (number: number, change: Partial<AtWork> = {}): AtWork => ({
	name: "acme/shop",
	key: `acme/shop#${number}`,
	branch: null,
	asking: false,
	...change,
});

/** `count` of them, none of those the waiting rows are about. */
const atWork = (count: number): AtWork[] => Array.from({ length: count }, (_, index) => working(100 + index));

/** A waiting session of its own piece of work. */
const row = (run: string, change: Parameters<typeof waiting>[0] = {}) =>
	waiting({ run, key: `acme/shop#${run}`, ...change });

const allOn = ["code", "review", "ship"].map((loop) => ({ factory, loop, on: true }));

const FREE = {
	full: new Map<string, string>(),
	held: new Map<string, ReadonlySet<string>>(),
	turns: new Map(),
	now: NOW,
};

describe("the sessions that find a place", () => {
	type Args = Parameters<typeof startable>;
	const chosen = (rows: Args[0], busy: Args[1], of: Args[2] = [on("m1")], loops: Args[3] = allOn) =>
		startable(rows, busy, of, loops, FREE).now.map((each) => each.run);

	it("are one for a machine, and what else waits for it says why", () => {
		const { now, later } = startable([row("r1"), row("r2"), row("r3")], [], [on("m1")], allOn, FREE);
		assert.deepEqual(
			now.map((each) => each.run),
			["r1"],
		);
		assert.deepEqual(
			later.map(({ row: each, waits, busy }) => [each.run, waits, busy]),
			["r2", "r3"].map((run) => [run, "busy", "the agent before has just begun"]),
		);
	});

	it("are one for each machine, however many factories work on it", () => {
		const [other, third] = [ids.thing("t2", FactoryKind), ids.thing("t3", FactoryKind)];
		const rows = [row("r1"), row("r2", { factory: other }), row("r3", { factory: third })];
		const loops = [factory, other, third].map((id) => ({ factory: id, loop: "code", on: true }));
		assert.deepEqual(chosen(rows, [], [on("m1"), on("m1", other), on("m2", third)], loops), ["r1", "r3"]);
	});

	it("are ten at most over all machines, those that wait for a person not counted", () => {
		const each = Array.from({ length: 12 }, (_, index) => ids.thing(`t${index + 10}`, FactoryKind));
		const rows = each.map((id, index) => row(`r${index + 10}`, { factory: id }));
		const machines = each.map((id, index) => on(`m${index}`, id));
		const loops = each.map((id) => ({ factory: id, loop: "code", on: true }));
		assert.equal(chosen(rows, [], machines, loops).length, 10);
		assert.deepEqual(chosen(rows, atWork(9), machines, loops), ["r10"], "one place left");
		assert.deepEqual(chosen(rows, atWork(10), machines, loops), []);
		const asking = [...atWork(9), working(7, { asking: true })];
		assert.deepEqual(chosen(rows, asking, machines, loops), ["r10"]);
	});

	it("are never at a piece of work, or on a branch, that another one is at", () => {
		const busy = [working(7, { branch: "factory/7-x" }), working(8, { asking: true })];
		const rows = [
			row("r1", { key: "acme/shop#7", task: "review" }),
			row("r2", { task: "ship", branch: "factory/7-x" }),
			row("r3", { key: "acme/shop#8" }),
			row("r4", { name: "acme/site", branch: "factory/7-x" }),
		];
		const { now, later } = startable(rows, busy, [on("m1")], allOn, FREE);
		assert.deepEqual(
			now.map((each) => each.run),
			["r4"],
			"the same branch in another repository is another one",
		);
		assert.deepEqual(
			later.map(({ row: each, waits }) => `${each.run} ${waits}`),
			["r2 taken", "r1 taken", "r3 taken"],
		);
	});

	it("are never two at one piece of work at once, also on two machines", () => {
		const other = ids.thing("t2", FactoryKind);
		const rows = [row("r1", { key: "acme/shop#7" }), row("r2", { key: "acme/shop#7", factory: other })];
		const loops = [factory, other].map((id) => ({ factory: id, loop: "code", on: true }));
		const { now, later } = startable(rows, [], [on("m1"), on("m2", other)], loops, FREE);
		assert.deepEqual([now.length, later.map(({ waits }) => waits)], [1, ["taken"]]);
	});

	it("are none of a loop that is off, but one a person ran by hand", () => {
		const off = [{ factory, loop: "code", on: false }];
		assert.deepEqual(chosen([row("r1"), row("r2", { byHand: true })], [], [on("m1")], off), ["r2"]);
	});
});

describe("the order and the reasons of what waits", () => {
	type Turns = Parameters<typeof startable>[4]["turns"];
	const loops = ["code", "review", "ship"].map((loop) => ({ factory, loop, on: loop !== "review" }));
	const rows = [row("r1"), row("r2", { task: "review" }), row("r3", { task: "ship" }), row("r4", { task: "ship" })];
	const all = ({ of = on("m1"), full = new Map<string, string>(), turns = new Map() as Turns, busy = atWork(0) }) => {
		const { now, later } = startable(rows, busy, [of], loops, { ...FREE, full, turns });
		return [now.map((each) => each.run), later.map(({ row: each, waits }) => `${each.run} ${waits}`)];
	};

	it("is first of all what a person wants first, and what they put on hold waits, however much room there is", () => {
		const turns: Turns = new Map([
			["r1", "first"],
			["r3", "hold"],
		]);
		assert.deepEqual(all({ turns }), [["r1"], ["r3 hold", "r4 busy", "r2 off"]]);
		assert.deepEqual(all({ turns, busy: atWork(10) }), [[], ["r1 place", "r3 hold", "r4 place", "r2 off"]]);
	});

	it("is repairs, then reviews, then new work, the oldest first", () => {
		assert.deepEqual(all({}), [["r3"], ["r4 busy", "r2 off", "r1 busy"]]);
	});

	it("is the repair of a red default branch before all of that, but for what a person wants first elsewhere", () => {
		const main = row("r9");
		const order = (turns: Turns, more: readonly ReturnType<typeof row>[] = []) => {
			const all = [...rows, ...more, main];
			const { now, later } = startable(all, atWork(10), [on("m1")], loops, { ...FREE, turns, leader: "r9" });
			assert.deepEqual(now, []);
			return later.map(({ row: each }) => each.run);
		};
		assert.deepEqual(order(new Map()), ["r9", "r3", "r4", "r2", "r1"]);
		assert.deepEqual(order(new Map([["r1", "first"]])), ["r9", "r1", "r3", "r4", "r2"], "in the same repository");
		const elsewhere = row("r5", { name: "acme/bakery" });
		const both: Turns = new Map([
			["r5", "first"],
			["r1", "first"],
		]);
		assert.deepEqual(order(new Map([["r5", "first"]]), [elsewhere])[0], "r5");
		assert.deepEqual(order(both, [elsewhere]).slice(0, 2), ["r9", "r1"]);
	});

	it("says that a repository's setup fails, and holds up no other", () => {
		const held = new Map([[placeKey(rows[0]!), new Set<string>()]]);
		const other = row("r5", { name: "acme/bakery" });
		const { now, later } = startable([...rows, other], [], [on("m1")], loops, { ...FREE, held });
		assert.deepEqual(
			[now, later.map(({ waits }) => waits)].flat().map((each) => (typeof each === "string" ? each : each.run)),
			["r5", "setup", "setup", "off", "setup"],
		);
	});

	it("says that the machine is full, and that all pauses until its time", () => {
		assert.deepEqual(all({ full: new Map([[factory, "1.2 GB of disk free"]]) }), [
			[],
			["r3 busy", "r4 busy", "r2 off", "r1 busy"],
		]);
		const pausing = (pausedUntil: EpochMs) => all({ of: on("m1", factory, pausedUntil) })[0];
		assert.deepEqual([pausing(at(1_000_001)), pausing(NOW)], [[], ["r3"]]);
	});
});

describe("the agents at work on a machine", () => {
	const other = ids.thing("t2", FactoryKind);
	const room = { kind: "free" } as const;
	const rooms = new Map([[factory, room]]);
	/** A made session of `of`, on `machine` since `ms`. */
	const made = (ms: number, machine: string, of = factory) =>
		waiting({ factory: of, session: "s1" as SessionId, machine: machine as MachineId, madeAt: at(ms) });
	const agents = (busy: Parameters<typeof waitingAt>[2], factories = [on("m1"), on("m1", other), on("m2")]) =>
		waitingAt(rooms, factories.slice(0, 2), busy, NOW).get(factory)?.agents;

	it("are those of every factory there, also one still being got ready, and none of another machine", () => {
		const unmade = waiting({ factory: other, madeAt: at(8) });
		assert.deepEqual(agents([made(5, "m1"), made(6, "m1", other), made(7, "m2"), unmade]), [
			{ since: 5, isMade: true },
			{ since: 6, isMade: true },
			{ since: 8, isMade: false },
		]);
		assert.deepEqual(agents([]), []);
	});

	it("count one that was made before the update as long at work, not as one still being got ready", () => {
		assert.deepEqual(agents([made(NO_TIME, "m1")]), [{ since: NO_TIME, isMade: true }]);
	});

	it("leave out one that waits for a person, and one that isn't made while its factory pauses", () => {
		const paused = [on("m1"), on("m1", other, at(2_000_000))];
		const five = [{ since: 5, isMade: true }];
		assert.deepEqual(agents([made(5, "m1"), { ...made(6, "m1"), asking: true }]), five);
		assert.deepEqual(agents([waiting({ factory: other }), made(5, "m1", other)], paused), five);
	});

	it("leave their room on the disk to a new folder, as do those that wait and start before it", () => {
		const factories = [on("m1"), on("m1", other), on("m2", ids.thing("t3", FactoryKind))];
		const late = at(NOW - 60 * 60_000);
		const busy = [waiting({ factory: other, madeAt: late }), made(late, "m1")];
		const queued = [
			waiting({ task: "code" }),
			waiting({ task: "review", factory: other }),
			waiting({ task: "ship" }),
			waiting({ task: "code", factory: ids.thing("t3", FactoryKind) }),
		];
		const under = (loop: "code" | "review" | "ship", rows = queued, atWork = busy) =>
			underWayFor({ factory, loop }, factories, { waiting: rows, busy: atWork }, NOW);
		// The one still being got ready has its folder to fill; the one made an hour ago has not.
		assert.deepEqual(under("code"), { unfilled: 4, isAlone: false });
		assert.deepEqual(under("review"), { unfilled: 3, isAlone: false }, "builds that wait hold no review back");
		assert.deepEqual(under("ship"), { unfilled: 2, isAlone: false });
		assert.deepEqual(under("review", [waiting({ task: "code" })], []), { unfilled: 0, isAlone: true });
		assert.deepEqual(under("code", [], [made(late, "m1")]), { unfilled: 0, isAlone: false });
	});

	it("are told of the factories with work that waits, and of no other", () => {
		assert.deepEqual([...waitingAt(rooms, [on("m1"), on("m1", other)], [], NOW).keys()], [factory]);
	});
});

describe("the next run", () => {
	it("comes at the latest a quarter of an hour after a good look, sooner after a failure, then slower", () => {
		const minutes = [null, 0, 1, 2, 3, 4, 5000].map((failures) => (nextRun(NOW, failures) - NOW) / 60_000);
		assert.deepEqual(minutes, [15, 5, 1, 2, 4, 5, 5]);
	});

	it("comes within a minute where the look waits for checks whose end no glance may show", () => {
		assert.equal(nextRun(NOW, null, { endsUnseen: true }) - NOW, 45_000);
	});

	it("comes after an hour in a quiet repository, but not later than elsewhere after a failure", () => {
		assert.equal(nextRun(NOW, null, { isQuiet: true }) - NOW, 60 * 60_000);
		assert.equal(nextRun(NOW, null, { isQuiet: true, endsUnseen: true }) - NOW, 45_000);
		assert.equal(nextRun(NOW, 1, { isQuiet: true }) - NOW, 60_000);
	});
});

describe("a repository's next check", () => {
	const at = NOW;
	const warned = { warnings: { check: [{ text: "No model is chosen." }] } };
	const old = epochPlus(at, -5 * 60_000);
	for (const [what, change, expected] of [
		["comes when something was to put right", { ...warned, checkedAt: old }, true],
		[
			"comes after a failure",
			{ failure: { text: "gh is not signed in.", at: old, retry: false }, checkedAt: old },
			true,
		],
		["isn't needed when all was well", { checkedAt: old }, false],
		[
			"isn't needed for what a loop said, which says it anew itself",
			{ warnings: { ship: warned.warnings.check }, checkedAt: old },
			false,
		],
		[
			"comes after a minute where trying again may be enough",
			{
				failure: { text: "The machine can't be reached.", at: epochPlus(at, -60_000), retry: true },
				checkedAt: epochPlus(at, -60_000),
			},
			true,
		],
		[
			"isn't due before that minute is over",
			{
				failure: { text: "The machine can't be reached.", at: epochPlus(at, -59_000), retry: true },
				checkedAt: epochPlus(at, -59_000),
			},
			false,
		],
		["waits five minutes", { ...warned, checkedAt: epochPlus(at, -4 * 60_000) }, false],
		["waits for the one that runs", { ...warned, checkedAt: old, checking: true }, false],
	] as const)
		it(what, () => assert.equal(wantsAnotherCheck(repositoryLine(change as Partial<RepositoryLine>), at), expected));
});

describe("which repair of a red default branch leads", () => {
	const mending = (run: string, repair: string, over: Partial<Mending> = {}): Mending => ({
		run,
		repair,
		isAtWork: false,
		isFirstTry: true,
		...over,
	});

	it("is the oldest one alone, and what its pull request needs", () => {
		assert.equal(leaderOf([]), undefined);
		assert.equal(leaderOf([mending("r2", "shop red-b"), mending("r1", "bakery red-a")]), "r1");
		assert.equal(leaderOf([mending("r3", "shop red-b"), mending("r5", "shop red-b")]), "r3");
	});

	it("is none while the leading one is at work, so that a check that is red now and then takes one place at most", () => {
		const atIt = mending("r1", "shop red-a", { isAtWork: true });
		assert.equal(leaderOf([atIt, mending("r0", "bakery red-b")]), undefined);
		assert.equal(leaderOf([atIt, mending("r4", "shop red-a")]), "r4", "another session of the same repair");
	});

	it("takes its turn like all other work from its second try on", () => {
		assert.equal(leaderOf([mending("r1", "shop red-a", { isFirstTry: false })]), undefined);
	});
});
