// The card made from the counts: what counts as one piece, whose month it is, and what is said where nothing is known.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import { scoreCard } from "../score-card.ts";
import type { Count, ScoreLine } from "../score-tables.ts";
import { SHOP } from "./kit.ts";
import { THING } from "./rows.ts";

const HOUR = 3_600_000;
/** Noon on a day, by the server's clock, whose months the card shows. */
const noon = (month: number, day: number, hours = 0) =>
	epochOf(new Date(2026, month - 1, day, 12).getTime() + hours * HOUR);
const NOW = noon(12, 22);

let number = 0;
/** The counts of a pull request merged on `ended`, three hours after its beginning. */
function merged(ended: ReturnType<typeof noon>, change: Partial<Count> = {}): ScoreLine {
	number++;
	const count: Count = {
		repository: SHOP,
		kind: "pull",
		number,
		title: `Change ${number}`,
		url: null,
		branch: `factory/${number}`,
		began: epochOf(ended - 3 * HOUR),
		whole: true,
		ending: "merged",
		ended,
		cameBack: null,
		waitingSince: null,
		waited: 0,
		cards: 0,
		tries: 0,
		rounds: 0,
		idleRounds: 0,
		reviews: 1,
		findings: 0,
		firstPassed: true,
		cost: 0,
		models: {},
		...change,
	};
	return { factory: THING, name: SHOP, key: `${SHOP}#${number}`, count };
}

describe("the score card", () => {
	it("puts each merge into its month, and the newest first", () => {
		const card = scoreCard(
			[merged(noon(12, 1)), merged(noon(11, 30)), merged(noon(12, 20)), merged(noon(10, 30))],
			NOW,
		);
		assert.deepEqual(
			[card.now.month, card.now.merged, card.before.month, card.before.merged],
			["2026-12", 2, "2026-11", 1],
		);
		assert.deepEqual(
			card.pieces.map(({ merged: when }) => when),
			[noon(12, 20), noon(12, 1), noon(11, 30), noon(10, 30)],
		);
	});

	it("takes the month before January from the old year", () => {
		assert.equal(scoreCard([], epochOf(new Date(2027, 0, 5).getTime())).before.month, "2026-12");
	});

	it("counts an issue and its pull request as one piece, from the issue's beginning", () => {
		const pull = merged(noon(12, 20), { waited: HOUR, cards: 1, cost: 1, models: { review: null } });
		const origin = merged(noon(12, 20, 1), {
			kind: "issue",
			branch: pull.count.branch,
			began: noon(12, 19),
			waited: HOUR,
			cards: 1,
			tries: 1,
			cost: 2,
			firstPassed: null,
			models: { code: { model: "m-1", effort: "high" } },
		});
		const { now, pieces } = scoreCard([origin, pull], NOW);
		assert.deepEqual([now.merged, now.minutes, now.cost, now.firstPassed], [1, 24 * 60, 3, { hits: 1, of: 1 }]);
		assert.equal(pieces.length, 1);
		assert.deepEqual(pieces[0]!.way, { minutes: 24 * 60, waited: 120, tries: 1, rounds: 0, findings: 0, cards: 2 });
		assert.deepEqual(pieces[0]!.steps, [
			{ task: "code", model: "m-1", effort: "high" },
			{ task: "review", model: null, effort: "" },
		]);
	});

	it("says what isn't known instead of a zero, and leaves it out of the figures", () => {
		const { now, pieces } = scoreCard([merged(noon(12, 20), { whole: false, firstPassed: null })], NOW);
		assert.deepEqual(now, {
			month: "2026-12",
			merged: 1,
			minutes: null,
			timed: 0,
			firstPassed: { hits: 0, of: 0 },
			idleRounds: { hits: 0, of: 0 },
			cameBack: { hits: 0, of: 1 },
			cost: null,
			priced: 0,
		});
		assert.deepEqual([pieces[0]!.way, pieces[0]!.cost], [null, null]);
	});

	it("takes the middle time, and the average cost of those that have one", () => {
		const long = (hours: number, cost = 0) =>
			merged(noon(12, 20), { began: epochOf(noon(12, 20) - hours * HOUR), cost });
		const { now } = scoreCard([long(1, 2), long(2), long(4, 4), long(100)], NOW);
		assert.deepEqual([now.minutes, now.timed, now.cost, now.priced], [180, 4, 3, 2]);
	});

	it("leaves out what was closed without a merge", () => {
		assert.equal(scoreCard([merged(noon(12, 20), { ending: "closed" })], NOW).now.merged, 0);
	});
});

describe("merged work that came back", () => {
	const share = (...lines: ScoreLine[]) => scoreCard(lines, NOW).now.cameBack.hits;

	it("was opened again within two weeks, or later and doesn't count", () => {
		assert.equal(share(merged(noon(12, 2), { cameBack: noon(12, 15) })), 1);
		assert.equal(share(merged(noon(12, 2), { cameBack: noon(12, 17) })), 0);
	});

	it("was reverted by a merged pull request of the same repository", () => {
		const bad = merged(noon(12, 10), { title: "Round prices" });
		const revert = { title: 'Revert "Round prices"' };
		assert.equal(share(bad, merged(noon(12, 11), revert)), 1);
		assert.equal(share(bad, merged(noon(12, 11), { ...revert, repository: "acme/blog" })), 0);
	});

	it("was the newest merge when the default branch turned red", () => {
		const red = merged(noon(12, 12), { kind: "main", ending: "", ended: null, began: noon(12, 12), branch: null });
		const [older, newest] = [merged(noon(12, 10)), merged(noon(12, 11))];
		assert.equal(share(older, newest, red), 1);
		assert.equal(share(red), 0);
	});
});
