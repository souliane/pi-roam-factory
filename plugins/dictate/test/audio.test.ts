// The microphone's samples as the speech service takes them, and the count of what it still owes.
import assert from "node:assert/strict";
import { it } from "node:test";
import { NOTHING_OWED, owedAfter, settled, silence, TARGET_RATE, toPcm16 } from "../audio.ts";

it("keeps 16 kHz samples one for one, clipped to 16 bits", () => {
	const pcm = toPcm16(new Float32Array([0, 1, -1, 2, -2, 0.5]), TARGET_RATE);
	assert.deepEqual([...pcm], [0, 32_767, -32_768, 32_767, -32_768, 16_383]);
});

it("averages the samples each 16 kHz sample covers", () => {
	const pcm = toPcm16(new Float32Array([0.2, 0.4, 0.6, -0.5, -0.5, -0.5]), 48_000);
	assert.deepEqual([...pcm], [Math.trunc(Math.fround(0.4) * 32_767), -16_384]);
});

it("gives a second of audio a second of samples, from any rate", () => {
	for (const rate of [8000, 16_000, 22_050, 44_100, 48_000]) {
		assert.equal(toPcm16(new Float32Array(rate), rate).length, TARGET_RATE, `from ${rate} Hz`);
	}
});

it("makes silence in 200 ms frames, at least as long as asked", () => {
	const frames = silence(1.5);
	assert.equal(frames.length, 8);
	assert.ok(frames.every((frame) => frame.length === 3200 && frame.every((sample) => sample === 0)));
});

it("is settled once every utterance that was spoken has its text", () => {
	let owed = NOTHING_OWED;
	assert.ok(settled(owed));
	const after = (type: string) => {
		owed = owedAfter(owed, type);
		return settled(owed);
	};
	assert.equal(after("speech_start"), false);
	assert.equal(after("speech_end"), false);
	assert.equal(after("speech_start"), false);
	assert.equal(after("final"), false, "the second is still being spoken");
	assert.equal(after("speech_end"), false);
	assert.equal(after("vad"), false, "another message changes nothing");
	assert.equal(after("final"), true);
	assert.equal(after("final"), true, "never below nothing");
	assert.equal(after("speech_start"), false);
});
