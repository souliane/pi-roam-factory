// When a loop of one's own runs: days, zones, and the two nights a year the clocks change.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import { nextTime, placedWhen } from "../own-loop-times.ts";
import type { When, WhenInput } from "../own-loops.ts";

const next = (when: When, now: string) => new Date(nextTime(when, epochOf(Date.parse(now)))).toISOString();
const at = (time: string, days: Extract<When, { kind: "days" }>["days"], zone = "Europe/Vienna"): When => ({
	kind: "days",
	days,
	at: time,
	zone,
});
const EVERY_DAY = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** The times it runs from `now` on, each found from the one before. */
function runs(when: When, now: string, count: number): string[] {
	const times: string[] = [];
	for (let from = now; times.length < count; from = times.at(-1)!) times.push(next(when, from));
	return times;
}

describe("every so many minutes", () => {
	it("is that long after now", () => {
		assert.equal(next({ kind: "every", minutes: 90 }, "2026-12-22T10:00:00Z"), "2026-12-22T11:30:00.000Z");
	});
});

describe("days of the week at a time", () => {
	const working = at("07:00", ["mon", "tue", "wed", "thu", "fri"]);

	it("is today while the time is ahead, else the next of its days", () => {
		// 22 December 2026 is a Tuesday; Vienna is an hour ahead.
		assert.equal(next(working, "2026-12-22T05:59:59Z"), "2026-12-22T06:00:00.000Z");
		assert.equal(next(working, "2026-12-22T06:00:00Z"), "2026-12-23T06:00:00.000Z");
		assert.equal(next(working, "2026-12-25T06:00:00Z"), "2026-12-28T06:00:00.000Z");
	});

	it("is a week away when it was the only day", () => {
		assert.equal(next(at("07:00", ["tue"]), "2026-12-22T06:00:00Z"), "2026-12-29T06:00:00.000Z");
	});

	it("goes by the day in its zone, not the server's", () => {
		// Already Wednesday in Auckland.
		assert.equal(next(at("07:00", ["wed"], "Pacific/Auckland"), "2026-12-22T12:00:00Z"), "2026-12-22T18:00:00.000Z");
	});

	it("is once for all the times that passed while nobody looked", () => {
		assert.equal(next(working, "2027-01-10T12:00:00Z"), "2027-01-11T06:00:00.000Z");
	});
});

describe("the nights the clocks change", () => {
	it("keep a morning at its hour", () => {
		const morning = at("07:00", [...EVERY_DAY]);
		assert.deepEqual(runs(morning, "2026-03-28T00:00:00Z", 2), [
			"2026-03-28T06:00:00.000Z",
			"2026-03-29T05:00:00.000Z",
		]);
		assert.deepEqual(runs(morning, "2026-10-24T00:00:00Z", 2), [
			"2026-10-24T05:00:00.000Z",
			"2026-10-25T06:00:00.000Z",
		]);
	});

	it("in spring move a time that isn't there an hour on, and skip no day", () => {
		assert.deepEqual(runs(at("02:30", [...EVERY_DAY]), "2026-03-28T00:00:00Z", 3), [
			"2026-03-28T01:30:00.000Z",
			"2026-03-29T01:30:00.000Z",
			"2026-03-30T00:30:00.000Z",
		]);
	});

	it("in autumn run once at a time that comes twice", () => {
		assert.deepEqual(runs(at("02:30", [...EVERY_DAY]), "2026-10-24T12:00:00Z", 2), [
			"2026-10-25T00:30:00.000Z",
			"2026-10-26T01:30:00.000Z",
		]);
	});
});

describe("a zone", () => {
	it("is the server's when none is given, and refused when nobody knows it", () => {
		const asked: WhenInput = { kind: "days", days: ["mon"], at: "07:00" };
		assert.deepEqual(placedWhen(asked), { ...asked, zone: new Intl.DateTimeFormat().resolvedOptions().timeZone });
		assert.throws(() => placedWhen({ ...asked, zone: "Europe/Atlantis" }), /no time zone/);
	});
});
