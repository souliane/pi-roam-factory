// Reading one conversation aloud, with a stand-in socket and sound: what is asked of the speech service and when, what
// is heard, and what stops it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { Reading, type ReadingProblem } from "../reading.ts";
import { Voice } from "../voice.ts";
import { Socket } from "./fake-socket.ts";
import { Audio, installFakes, removeFakes } from "./fakes.ts";
import { type Answer, answer, view } from "./views.ts";

const MANNER = { voice: "one-B", language: "de", speed: 1.25 };
const FIVE = "One. Two. Three. Four. Five.";

beforeEach(() => {
	Object.assign(globalThis, { location: { origin: "https://pi.test" } });
	installFakes();
});
const readings: Reading[] = [];
afterEach(() => {
	for (const reading of readings.splice(0)) reading.end();
	mock.timers.reset();
	removeFakes();
	delete (globalThis as Record<string, unknown>).location;
	delete (navigator as unknown as Record<string, unknown>).mediaDevices;
});

const tick = () => new Promise((resolve) => setImmediate(resolve));

/** A reading that follows an empty conversation, its page allowed to sound. */
async function following({ address = async () => "/speak/s?token=one" } = {}) {
	const voice = new Voice();
	voice.unlock();
	await tick();
	const problems: (ReadingProblem | undefined)[] = [];
	const states: boolean[] = [];
	const reading = new Reading({
		voice,
		address,
		manner: () => MANNER,
		onReading: (now) => states.push(now),
		onProblem: (problem) => problems.push(problem),
	});
	readings.push(reading);
	reading.follow(view([]));
	/** Follows `entries` and answers the socket, ready. */
	const hear = async (entries: readonly Answer[], written?: Answer) => {
		const before = Socket.opened.length;
		reading.follow(view(entries, written));
		await tick();
		const socket = Socket.opened.at(-1);
		if (Socket.opened.length > before) socket!.says("ready");
		return socket!;
	};
	return { voice, reading, problems, states, hear };
}

const texts = (socket: Socket) => socket.asked.map(({ text }) => text);

describe("reading aloud", () => {
	it("asks for three sentences at a time, as the person chose, and for the next once one was heard", async () => {
		const { hear, states } = await following();
		const socket = await hear([answer(1, 10, FIVE)]);
		assert.equal(socket.url, "wss://pi.test/speak/s?token=one");
		assert.deepEqual(socket.asked[0], { type: "speak", id: "1", text: "One.", ...MANNER });
		assert.deepEqual(texts(socket), ["One.", "Two.", "Three."]);
		socket.speaks("1", 2);
		assert.deepEqual(texts(socket), ["One.", "Two.", "Three."], "not heard yet");
		assert.deepEqual([...Audio.playing[0]!.buffer!.data], [1 / 0x80_00, -2 / 0x80_00, 3 / 0x80_00]);
		assert.deepEqual(
			Audio.playing.map(({ at }) => at),
			[0, 3 / 24_000],
			"one after the other",
		);
		Audio.playing[0]!.heard();
		assert.equal(socket.asked.length, 3);
		Audio.playing[0]!.heard();
		assert.deepEqual(texts(socket).slice(3), ["Four."]);
		for (const id of ["2", "3", "4", "5"]) {
			socket.speaks(id);
			assert.deepEqual(states, [true]);
			Audio.playing[0]!.heard();
		}
		assert.deepEqual(texts(socket).slice(3), ["Four.", "Five."]);
		assert.deepEqual(states, [true, false]);
	});

	it("reads an answer while it is written, over one socket, and each sentence once", async () => {
		const { hear, states } = await following();
		const socket = await hear([], answer(0, 10, "One. Tw"));
		assert.deepEqual(texts(socket), ["One."]);
		socket.speaks("1");
		Audio.playing[0]!.heard();
		assert.deepEqual(states, [true, false], "nothing to say meanwhile");
		await hear([], answer(0, 10, "One. Two. Th"));
		await hear([answer(1, 10, "One. Two. Three.")]);
		await hear([answer(1, 10, "One. Two. Three.")]);
		assert.equal(Socket.opened.length, 1);
		assert.deepEqual(texts(socket), ["One.", "Two.", "Three."]);
	});

	it("is silent at once when stopped, leaves the rest of that answer and reads the next", async () => {
		const { voice, reading, hear, states } = await following();
		const socket = await hear([], answer(0, 10, `${FIVE} And`));
		socket.speaks("1");
		assert.equal(Audio.playing.length, 1);
		reading.stop();
		assert.equal(Audio.playing.length, 0);
		assert.equal(socket.cancels, 1);
		assert.deepEqual(states, [true, false]);
		// What the service still sends of it is not heard.
		socket.speaks("2");
		assert.equal(Audio.playing.length, 0);
		await hear([], answer(0, 10, `${FIVE} And six. And`));
		await hear([answer(1, 10, `${FIVE} And six. And seven.`)]);
		assert.equal(socket.asked.length, 3);
		await hear([answer(1, 10, `${FIVE} And six. And seven.`)], answer(0, 20, "Next one. A"));
		assert.deepEqual(texts(socket).slice(3), ["Next one."]);
		assert.ok(voice.turn(reading));
	});

	it("stops with the agent", async () => {
		const { hear } = await following();
		const socket = await hear([], answer(0, 10, "One. Two. Th"));
		socket.speaks("1");
		await hear([{ ...answer(1, 10, "One. Two. Th"), stopReason: "aborted" }]);
		assert.equal(Audio.playing.length, 0);
		assert.equal(socket.cancels, 1);
	});

	it("doesn't begin an answer it couldn't begin in time: a page not allowed to sound, dictation, another voice", async () => {
		const { voice, hear } = await following();
		const by = {};
		voice.hold(by);
		await hear([], answer(0, 10, "One. Tw"));
		voice.release(by);
		await hear([], answer(0, 10, "One. Two. Th"));
		assert.ok(voice.turn(by));
		await hear([answer(1, 10, "One. Two. Three.")], answer(0, 20, "One. Tw"));
		voice.done(by);
		voice.close();
		await hear([answer(1, 10, ""), answer(2, 20, "One. Two.")], answer(0, 30, "One. Tw"));
		assert.equal(Socket.opened.length, 0);
		voice.unlock();
		await tick();
		const socket = await hear([answer(3, 30, "One. Two."), answer(4, 40, "New.")]);
		assert.deepEqual(texts(socket), ["New."]);
	});

	it("forgets the conversation at its end: what it says meanwhile is old", async () => {
		const { reading, hear } = await following();
		const socket = await hear([], answer(0, 10, "One. Tw"));
		reading.end();
		assert.equal(socket.readyState, 3);
		await hear([answer(1, 10, "One. Two."), answer(2, 20, "More.")]);
		assert.equal(Socket.opened.length, 1);
		assert.deepEqual(texts(await hear([answer(3, 30, "New.")])), ["New."]);
	});
});

describe("when the speech server fails", () => {
	it("says so without an address, and reads the next answer once there is one", async () => {
		let reachable = false;
		const { hear, problems, states } = await following({
			address: async () => {
				if (reachable) return "/speak/s?token=one";
				throw new Error("offline");
			},
		});
		await hear([answer(1, 10, "One.")]);
		assert.deepEqual([problems, states], [["notReached"], [true, false]]);
		reachable = true;
		const socket = await hear([answer(2, 20, "Two.")]);
		socket.speaks("1");
		assert.deepEqual(problems, ["notReached", undefined]);
	});

	it("says so when the connection closes while it reads, not between two answers", async () => {
		const { hear, problems } = await following();
		const first = await hear([answer(1, 10, "One.")]);
		first.speaks("1");
		Audio.playing[0]!.heard();
		first.onclose?.();
		assert.deepEqual(problems, [undefined]);
		const second = await hear([answer(2, 20, "Two.")]);
		assert.notEqual(second, first);
		second.speaks("2");
		second.onclose?.();
		assert.deepEqual(problems.at(-1), "notReached");
		assert.equal(Audio.playing.length, 0);
	});

	it("says so when a sentence is refused", async () => {
		const { hear, problems, states } = await following();
		const socket = await hear([answer(1, 10, "One. Two.")]);
		socket.onmessage?.({ data: JSON.stringify({ type: "error", id: "1", error: "unknown voice" }) });
		assert.deepEqual([problems, states], [["notRead"], [true, false]]);
	});

	it("gives up on a service that keeps silent, but not on a long sentence being heard", async () => {
		const { hear, problems } = await following();
		mock.timers.enable({ apis: ["setTimeout"] });
		const socket = await hear([answer(1, 10, "One. Two.")]);
		socket.speaks("1");
		socket.speaks("2");
		mock.timers.tick(60_000);
		assert.deepEqual(problems, [undefined, undefined]);
		Audio.playing[0]!.heard();
		Audio.playing[0]!.heard();
		mock.timers.tick(30_000);
		assert.equal(socket.readyState, 3, "let go of when nothing comes");
		const next = await hear([answer(2, 20, "Three.")]);
		mock.timers.tick(20_000);
		assert.deepEqual(problems.at(-1), "notReached");
		assert.equal(next.readyState, 3);
	});
});
