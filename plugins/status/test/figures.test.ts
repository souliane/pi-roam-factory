// What the machine says about its room, what the line says of it and of the allowance, and what a phone shows.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import type { Allowance, Room } from "../contract.ts";
import type { Figure, Tone } from "../contract.web.ts";
import { leftOver, mostUrgent, roomTones, whyUnknown } from "../figures.ts";
import { figuresIn, roomAfter } from "../room.ts";

const NOW = epochOf(Date.UTC(2026, 11, 22, 12));
const MINUTE = 60_000;
const later = (minutes: number): EpochMs => epochOf(NOW + minutes * MINUTE);

const PRINTED =
	"load 0.52\nprocessors 4\nMemTotal 16000000\nMemAvailable 4000000\ndiskFree 90000000\ndiskTotal 200000000\n";

describe("the room of a machine", () => {
	it("is what it says, as shares in use", () => {
		assert.deepEqual(roomAfter(null, figuresIn(PRINTED), NOW), {
			at: NOW,
			away: false,
			load: 0.52,
			processors: 4,
			memory: 0.75,
			disk: 0.55,
		});
	});

	it("leaves out what it doesn't tell: a Mac tells no memory", () => {
		const { memory, load } = roomAfter(null, figuresIn("load 1.5\nprocessors \nMemTotal\nnonsense"), NOW);
		assert.deepEqual([memory, load], [null, 1.5]);
	});

	it("keeps its last figures with their time while it can't be asked", () => {
		const before = roomAfter(null, figuresIn(PRINTED), NOW);
		assert.deepEqual(roomAfter(before, undefined, later(1)), { ...before, away: true });
		assert.equal(roomAfter(null, undefined, NOW).at, null);
	});

	it("is tight when it is nearly used up, and calm where nothing is known", () => {
		const room: Room = { at: NOW, away: false, load: 4.1, processors: 4, memory: 0.85, disk: 0.84 };
		assert.deepEqual(roomTones(room), { load: "tight", memory: "tight", disk: "calm" });
		assert.deepEqual(roomTones({ ...room, load: null, memory: null }), {
			load: "calm",
			memory: "calm",
			disk: "calm",
		});
	});
});

describe("the allowance", () => {
	const told = (at: EpochMs | null, problem: Allowance["problem"] = null): Allowance => ({ at, problem, logins: [] });

	it("isn't told as true once it was written long ago", () => {
		assert.equal(whyUnknown(told(later(-30)), NOW), null);
		assert.equal(whyUnknown(told(later(-31)), NOW), "old");
		assert.equal(whyUnknown(told(null, "away"), NOW), "away");
	});

	it("is the mean of what is known, and the next time more comes", () => {
		const login = (left: number | null, backAt: EpochMs | null) => ({ name: "ada", left, backAt, seenAt: NOW });
		assert.deepEqual(leftOver([login(0.2, later(90)), login(0.6, later(30)), login(null, null)]), {
			left: 0.4,
			backAt: later(30),
		});
		assert.deepEqual(leftOver([login(1, later(30))]), { left: 1, backAt: null });
		assert.equal(leftOver([login(null, null)]), null);
	});
});

describe("a phone", () => {
	const figure = (key: string, tone: Tone): Figure => ({ key, tone, words: key });
	const keys = (...figures: Figure[]) => mostUrgent(figures).map(({ key }) => key);

	it("shows the two that matter most: what is wrong first, of two alike the later one", () => {
		const [load, disk] = [figure("load", "tight"), figure("disk", "tight")];
		assert.deepEqual(keys(load, disk, figure("away", "wrong"), figure("work", "calm")), ["away", "disk"]);
	});

	it("shows the last one while all is calm, and nothing for nothing", () => {
		assert.deepEqual(keys(figure("load", "calm"), figure("work", "calm")), ["work"]);
		assert.deepEqual(keys(), []);
	});
});
