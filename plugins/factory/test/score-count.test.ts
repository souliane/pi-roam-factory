// What is counted of a piece of work while the loops take it on its way.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import type { Item } from "../engine/shapes.ts";
import { counted, isForgotten, type Ticked } from "../score-count.ts";
import type { ScoreLine } from "../score-tables.ts";
import type { ItemLine } from "../tables.ts";
import { issue, SHOP } from "./kit.ts";
import { itemLine, sessionLine } from "./rows.ts";

const START = Date.parse("2026-12-22T10:00:00Z");
const at = (minutes: number) => epochOf(START + minutes * 60_000);
const KEY = `${SHOP}#8`;

/** A pull request in `state` since the `minute`. */
function pull(state: Item["state"], minute: number, item: Partial<Item> = {}, row: Partial<ItemLine> = {}): ItemLine {
	const since = new Date(at(minute)).toISOString();
	const made = issue({
		key: KEY,
		kind: "pull",
		number: 8,
		state,
		head: "aaa",
		branch: "factory/7-x",
		tries: 0,
		since,
		...item,
	});
	return itemLine(made, row);
}

type Step = Partial<Pick<Ticked, "told">> & {
	readonly minute: number;
	readonly row?: ItemLine;
	readonly sessions?: Ticked["before"]["sessions"];
	readonly asks?: number;
};

/** The counts after `steps`, each a tick that leaves the row so. */
function countsAfter(steps: readonly Step[], first?: ItemLine): ScoreLine | undefined {
	let lines: ScoreLine[] = [];
	let before = first === undefined ? [] : [first];
	for (const { minute, row, sessions = [], asks = 0, told } of steps) {
		const items = row === undefined ? [] : [row];
		const changed = counted(lines, {
			before: { items: before, sessions },
			after: {
				items,
				gone: row === undefined ? before.map(({ key }) => key) : [],
				asks: Array.from({ length: asks }, () => ({ key: KEY }) as never),
			},
			told: told ?? { sessions: [], questions: [] },
			now: at(minute),
		});
		lines = [...lines.filter(({ key }) => !changed.some((each) => each.key === key)), ...changed];
		before = items;
	}
	return lines[0];
}

const count = (steps: readonly Step[], first?: ItemLine) => countsAfter(steps, first)!.count;
/** A tick that hears of a review's report. */
const report = (verdict: "pass" | "changes", findings: number) => ({
	sessions: [
		sessionLine({
			run: "v",
			key: KEY,
			task: "review",
			status: "ended",
			report: JSON.stringify({
				verdict,
				summary: "Read whole.",
				findings: Array.from({ length: findings }, () => ({ text: "It rounds down.", blocking: true })),
				asked: [],
			}),
		}),
	],
	told: { sessions: ["v"], questions: [] },
});

describe("the counts of a piece of work", () => {
	it("add up over its whole way to the merge", () => {
		const whole = count([
			{ minute: 0, row: pull("reviewing", 0) },
			{ minute: 10, row: pull("findings", 10), ...report("changes", 2) },
			{ minute: 12, row: pull("fixing", 12) },
			{ minute: 30, row: pull("found", 30, { rounds: 1, head: "bbb" }) },
			{ minute: 31, row: pull("reviewing", 31, { rounds: 1, head: "bbb" }) },
			{ minute: 40, row: pull("ready", 40, { rounds: 1, head: "bbb" }), ...report("pass", 0) },
			{ minute: 41, row: pull("asked-to-merge", 41, { rounds: 1, head: "bbb" }), asks: 1 },
			{ minute: 71, row: pull("merging", 71, { rounds: 1, head: "bbb" }) },
			{ minute: 72, row: pull("merged", 72, { rounds: 1, head: "bbb" }, { cost: 0.5 }) },
		]);
		const { title: _title, url: _url, ...rest } = whole;
		assert.deepEqual(rest, {
			repository: SHOP,
			kind: "pull",
			number: 8,
			branch: "factory/7-x",
			began: at(0),
			whole: true,
			ending: "merged",
			ended: at(72),
			cameBack: null,
			waitingSince: null,
			waited: 30 * 60_000,
			cards: 1,
			tries: 0,
			rounds: 1,
			idleRounds: 0,
			reviews: 2,
			findings: 2,
			firstPassed: false,
			cost: 0.5,
			models: {},
		});
	});

	it("keep the tries that a success sets back to zero", () => {
		const { tries } = count([
			{ minute: 0, row: pull("found", 0) },
			{ minute: 5, row: pull("found", 5, { tries: 1 }) },
			{ minute: 9, row: pull("found", 9, { tries: 0 }) },
			{ minute: 12, row: pull("found", 12, { tries: 1 }) },
		]);
		assert.equal(tries, 2);
	});

	it("know a round whose repair left the commit as it was", () => {
		const { rounds, idleRounds } = count([
			{ minute: 0, row: pull("fixing", 0) },
			{ minute: 5, row: pull("found", 5, { rounds: 1 }) },
			{ minute: 6, row: pull("fixing", 6, { rounds: 1 }) },
			{ minute: 9, row: pull("found", 9, { rounds: 2, head: "bbb" }) },
		]);
		assert.deepEqual([rounds, idleRounds], [2, 1]);
	});

	it("count a session's own question as waiting for a person", () => {
		const { waited } = count([
			{ minute: 0, row: pull("fixing", 0, {}, { waits: "answer" }) },
			{ minute: 20, row: pull("fixing", 0) },
			{ minute: 90, row: pull("found", 90) },
		]);
		assert.equal(waited, 20 * 60_000);
	});

	it("say that work under way before is known only in part", () => {
		const under = pull("reviewing", -60, {}, { review: ids.session("s") });
		assert.equal(count([{ minute: 0, row: pull("ready", 0) }], under).whole, false);
		assert.equal(count([{ minute: 0, row: pull("reviewing", 0) }], pull("found", -60)).began, at(-60));
	});

	it("leave out what was over before, and end what is no longer listed", () => {
		assert.equal(countsAfter([{ minute: 0, row: pull("merged", -500) }], pull("merged", -500)), undefined);
		const { ending, ended } = count([{ minute: 0, row: pull("found", 0) }, { minute: 7 }]);
		assert.deepEqual([ending, ended], ["closed", at(7)]);
	});

	it("note when merged work is taken up again", () => {
		const { ending, cameBack } = count([
			{ minute: 0, row: pull("found", 0) },
			{ minute: 5, row: pull("merged", 5) },
			{ minute: 60, row: pull("found", 60) },
		]);
		assert.deepEqual([ending, cameBack], ["", at(60)]);
	});
});

it("counts are forgotten after a hundred days", () => {
	const line = countsAfter([{ minute: 0, row: pull("merged", 0) }], pull("found", 0))!;
	const days = (many: number) => epochOf(START + many * 86_400_000) as EpochMs;
	assert.deepEqual([isForgotten(line, days(99)), isForgotten(line, days(101))], [false, true]);
});
