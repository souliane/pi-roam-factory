// What `finish` answers, which a send waits on: whether all that was said is written.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { Dictation, type Problem } from "../dictation.ts";
import { Socket } from "./fake-socket.ts";
import { installFakes, removeFakes } from "./fakes.ts";

beforeEach(() => {
	Object.assign(globalThis, { location: { origin: "http://pi.test" } });
	installFakes();
});
afterEach(() => {
	mock.timers.reset();
	removeFakes();
	delete (globalThis as Record<string, unknown>).location;
	delete (navigator as unknown as Record<string, unknown>).mediaDevices;
});

async function listening() {
	const texts: string[] = [];
	const problems: Problem[] = [];
	const dictation = new Dictation({
		address: async () => "/listen",
		onText: (text) => texts.push(text),
		onPhase: () => {},
		onProblem: (problem) => problem !== undefined && problems.push(problem),
	});
	await dictation.start();
	const socket = Socket.opened.at(-1)!;
	socket.says("ready");
	assert.equal(dictation.phase, "listening");
	mock.timers.enable({ apis: ["setTimeout"] });
	return { dictation, socket, texts, problems };
}

it("answers true once the last words are written", async () => {
	const { dictation, socket, texts } = await listening();
	const finished = dictation.finish();
	mock.timers.tick(250);
	assert.ok(socket.finished);
	socket.hears("the end");
	socket.says("vad");
	assert.equal(await finished, true);
	assert.deepEqual(texts, ["the end"]);
});

it("answers false, and says so, when the last words don't come in time", async () => {
	const { dictation, socket, problems } = await listening();
	const finished = dictation.finish();
	mock.timers.tick(250);
	socket.says("speech_start");
	socket.says("speech_end");
	socket.says("vad");
	mock.timers.tick(15_000);
	assert.equal(await finished, false);
	assert.deepEqual(problems, ["incomplete"]);
	assert.equal(dictation.phase, "idle");
});

it("answers false when the connection closes first, or had closed", async () => {
	const lost = await listening();
	const finished = lost.dictation.finish();
	lost.socket.onclose?.();
	assert.equal(await finished, false);
	assert.deepEqual(lost.problems, ["incomplete"]);
	mock.timers.reset();

	const closed = await listening();
	closed.socket.readyState = 3;
	assert.equal(await closed.dictation.finish(), false);
	assert.deepEqual(closed.problems, ["incomplete"]);
});

it("answers false when given up, and true with nothing being dictated", async () => {
	const { dictation } = await listening();
	const finished = dictation.finish();
	dictation.toggle();
	assert.equal(await finished, false);
	assert.equal(await dictation.finish(), true);
});
