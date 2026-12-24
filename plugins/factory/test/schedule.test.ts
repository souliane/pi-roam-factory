// When what runs: which loops are due, which waiting sessions find a place, when a loop runs next.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type EpochMs, epochOf, epochPlus, NO_TIME } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { FactoryKind } from "../contract.ts";
import {
	dueLoops,
	Looks,
	loopKey,
	nextRun,
	placeKey,
	startable,
	TICKS_MAX,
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
});

describe("the loops GitHub has news for", () => {
	const later = at(2_000_000);
	const resting = run({ nextRunAt: later, lastRunAt: at(1) });
	const seen = new Map([["acme/shop", { code: ["#7"], review: [], ship: [] }]]);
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

describe("the sessions that find a place", () => {
	const limits = [{ factory, agents: 2, pausedUntil: NO_TIME }];
	const free = {
		full: new Map<string, string>(),
		held: new Map<string, ReadonlySet<string>>(),
		turns: new Map(),
		now: NOW,
	};
	const on = [{ factory, loop: "code", on: true }];
	const off = [{ factory, loop: "code", on: false }];
	type Args = Parameters<typeof startable>;
	const chosen = (rows: Args[0], working: number, of: Args[2], loops: Args[3], on = free) =>
		startable(rows, working, of, loops, on).now.map((row) => row.run);

	it("are the oldest, up to the limit", () => {
		const three = ["r1", "r2", "r3"].map((id) => waiting({ run: id }));
		assert.deepEqual(chosen(three, 0, limits, on), ["r1", "r2"]);
		assert.deepEqual(chosen(three, 1, limits, on), ["r1"]);
		assert.deepEqual(chosen(three, 2, limits, on), []);
	});

	it("are none of a loop that is off, but one a person ran by hand", () => {
		assert.deepEqual(chosen([waiting({}), waiting({ run: "r2", byHand: true })], 0, limits, off), ["r2"]);
	});
});

describe("the order and the reasons of what waits", () => {
	type Turns = Parameters<typeof startable>[4]["turns"];
	const limits = [{ factory, agents: 1, pausedUntil: NO_TIME }];
	const loops = ["code", "review", "ship"].map((loop) => ({ factory, loop, on: loop !== "review" }));
	const rows = [
		waiting({ run: "r1" }),
		waiting({ run: "r2", task: "review" }),
		waiting({ run: "r3", task: "ship" }),
		waiting({ run: "r4", task: "ship" }),
	];
	const all = (of = limits, full = new Map<string, string>(), turns: Turns = new Map()) => {
		const { now, later } = startable(rows, 0, of, loops, {
			full,
			held: new Map<string, ReadonlySet<string>>(),
			turns,
			now: NOW,
		});
		return [now.map((row) => row.run), later.map(({ row, waits }) => `${row.run} ${waits}`)];
	};

	it("is first of all what a person wants first, and what they put on hold waits, however much room there is", () => {
		const turns: Turns = new Map([
			["r1", "first"],
			["r3", "hold"],
		]);
		const room = [{ factory, agents: 9, pausedUntil: NO_TIME }];
		assert.deepEqual(all(limits, new Map(), turns), [["r1"], ["r3 hold", "r4 place", "r2 off"]]);
		assert.deepEqual(all(room, new Map(), turns), [
			["r1", "r4"],
			["r3 hold", "r2 off"],
		]);
	});

	it("is repairs, then reviews, then new work, the oldest first", () => {
		assert.deepEqual(all(), [["r3"], ["r4 place", "r2 off", "r1 place"]]);
	});

	it("says that a repository's setup fails, and holds up no other", () => {
		const held = new Map([[placeKey(rows[0]!), new Set<string>()]]);
		const other = waiting({ run: "r5", name: "acme/books" });
		const { now, later } = startable([...rows, other], 0, limits, loops, {
			full: new Map(),
			held,
			turns: new Map(),
			now: NOW,
		});
		assert.deepEqual(
			[now, later.map(({ waits }) => waits)].flat().map((each) => (typeof each === "string" ? each : each.run)),
			["r5", "setup", "setup", "off", "setup"],
		);
	});

	it("says that the machine is full, and that all pauses until its time", () => {
		assert.deepEqual(all(limits, new Map([[factory, "1.2 GB of disk free"]])), [
			[],
			["r3 busy", "r4 busy", "r2 off", "r1 busy"],
		]);
		const pausing = (pausedUntil: EpochMs) => all([{ factory, agents: 1, pausedUntil }])[0];
		assert.deepEqual([pausing(at(1_000_001)), pausing(NOW)], [[], ["r3"]]);
	});
});

describe("the next run", () => {
	it("comes at the latest a quarter of an hour after a good look, sooner after a failure, then slower", () => {
		const minutes = [null, 0, 1, 2, 3, 4, 5000].map((failures) => (nextRun(NOW, failures) - NOW) / 60_000);
		assert.deepEqual(minutes, [15, 5, 1, 2, 4, 5, 5]);
	});

	it("comes within a minute where the look waits for checks whose end no glance may show", () => {
		assert.equal(nextRun(NOW, null, true) - NOW, 45_000);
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
