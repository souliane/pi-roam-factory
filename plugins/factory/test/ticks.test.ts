// What a tick's answer does to the rows.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf, type RequestId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { FactoryKind } from "../contract.ts";
import type { TickOutput } from "../engine/shapes.ts";
import type { QuestionLine } from "../tables.ts";
import { applied, type Before, storedItem } from "../ticks.ts";
import { SHOP, issue as written } from "./kit.ts";
import { repositoryLine } from "./rows.ts";

const factory = ids.thing("t1", FactoryKind);
/** An issue as a job keeps it. */
const issue = (change: Parameters<typeof written>[0] = {}) => {
	const item = written(change);
	return { ...item, weakened: [...item.weakened] };
};
const NOW = epochOf(Date.parse("2026-12-22T10:05:00Z"));
const none = { sessions: [], questions: [] };
const before: Before = {
	repository: repositoryLine({ factory, name: SHOP, repository: SHOP, public: true }),
	loop: "code",
	byHand: false,
	items: [],
	sessions: [],
	questions: [],
};
const start = {
	type: "start",
	key: `${SHOP}#7`,
	task: "code",
	title: "Build #7",
	facts: { number: 7 },
	branch: "factory/7-x",
	head: null,
	folder: "/srv/x",
	env: { FACTORY_NAME: "acme-shop-7" },
} as const;
const ask: Extract<TickOutput["actions"][number], { type: "ask" }> = {
	type: "ask",
	key: `${SHOP}#7`,
	card: "outsider",
	text: "Start work on #7 by zoe?",
	choices: ["Start", "No"],
	links: [],
};

function apply(answer: Partial<TickOutput>, rows: Partial<Before> = {}, told = none as Parameters<typeof applied>[2]) {
	let made = 0;
	return applied(
		{ ...before, ...rows },
		{ items: [], actions: [], log: [], warnings: [], steps: [], ...answer },
		told,
		NOW,
		() => `new-${++made}`,
	);
}

describe("a tick's answer", () => {
	it("becomes the rows to write", (t) => {
		t.assert.snapshot(apply({ items: [issue()], actions: [start, { ...ask, key: `${SHOP}#8` }] }));
	});

	it("starts nothing for a piece of work whose session isn't told yet, and again once it is", () => {
		const { starts } = apply({ actions: [start, start] });
		assert.equal(starts.length, 1);
		const [first] = starts;
		assert.equal(apply({ actions: [start] }, { sessions: [first!] }).starts.length, 0);
		const ended = { ...first!, status: "ended" } as const;
		assert.equal(apply({ actions: [start] }, { sessions: [ended] }).starts.length, 0);
		assert.equal(
			apply({ actions: [start] }, { sessions: [ended] }, { ...none, sessions: ["new-1"] }).starts.length,
			1,
		);
	});

	it("ends the session of a key the engine stops, and starts none it stopped at once", () => {
		const stop = { type: "stop", key: start.key } as const;
		const [row] = apply({ actions: [start] }).starts;
		assert.deepEqual(apply({ actions: [stop, stop] }, { sessions: [row!] }).halted, [row]);
		const both = apply({ items: [issue()], actions: [start, stop] });
		assert.deepEqual([both.starts, both.halted, both.items[0]!.waits], [[], [], ""]);
		assert.deepEqual(apply({ actions: [stop] }).halted, []);
		// Stopped and started again in one answer: the old one ends, a new one begins.
		const again = apply({ actions: [stop, start] }, { sessions: [row!] });
		assert.deepEqual([again.halted.length, again.starts.length], [1, 1]);
	});

	it("keeps what a check found as the engine said it", () => {
		const groundwork = {
			verdict: "wait",
			why: "The till comes first.",
			instead: "After #3.",
			context: [{ from: "#3", what: "It moves the till.", url: null }],
			couldNotRead: ["#4"],
			decision: null,
		} as const;
		assert.deepEqual(storedItem(written({ groundwork, checked: "1a" })), written({ groundwork, checked: "1a" }));
	});

	it("asks once per piece of work, and takes back only what is open", () => {
		const { asks } = apply({ actions: [ask, ask] });
		assert.equal(asks.length, 1);
		const questions: QuestionLine[] = [asks[0]!];
		assert.deepEqual(apply({ actions: [ask] }, { questions }).asks, []);
		const back = { type: "withdraw", key: ask.key } as const;
		assert.deepEqual(apply({ actions: [back, back] }, { questions }).withdrawn, questions);
		assert.deepEqual(apply({ actions: [back] }).withdrawn, []);
		assert.deepEqual(apply({ actions: [ask, back] }), { ...apply({}), asks: [] });
		// Answered and told: the next question is a new one.
		assert.equal(apply({ actions: [ask] }, { questions }, { ...none, questions: ["new-1"] }).asks.length, 1);
	});

	it("keeps an item's session and card, and drops the items that are gone", () => {
		const session = ids.session("s1");
		const other = ids.session("s2");
		const request = "r1" as RequestId;
		const [asked] = apply({ actions: [ask] }).asks;
		const [row] = apply({ items: [issue()] }).items;
		const items = [
			{ ...row!, building: session, review: other, request },
			{ ...row!, key: "gone", item: { ...row!.item, state: "merged" as const } },
		];
		const after = apply({ items: [issue({ state: "asked" })] }, { items, questions: [asked!] });
		assert.deepEqual(
			after.items.map((each) => [each.building, each.review, each.request, each.item.state]),
			[[session, other, request, "asked"]],
		);
		assert.deepEqual(after.gone, ["gone"]);
		// Its question is gone: the line names no card.
		assert.equal(apply({ items: [issue()] }, { items }).items[0]!.request, "");
	});

	it("keeps a ticket that was written while the engine looked, and has it looked at soon", () => {
		const [ticket] = apply({ items: [issue({ key: `${SHOP}#ticket:t9`, kind: "ticket", state: "found" })] }).items;
		const after = apply({ items: [issue()] }, { items: [ticket!] });
		assert.deepEqual([after.gone, after.hasNews], [[], true]);
		assert.equal(apply({ items: [issue()] }).hasNews, false);
	});

	it("puts a ticket's pull request under the ticket", () => {
		const branch = "factory/ticket-t9";
		const ticket = issue({ key: `${SHOP}#ticket:t9`, kind: "ticket", number: null, url: null, branch });
		const pull = issue({ key: `${SHOP}#20`, kind: "pull", number: 20, branch });
		const rows = apply({ items: [ticket, pull, issue()] }).items;
		assert.deepEqual(
			rows.map((row) => row.ticket),
			["t9", "t9", ""],
		);
	});
});
