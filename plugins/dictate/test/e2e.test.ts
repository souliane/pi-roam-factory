// End to end on a real server: a person signed in by the sign-in plugin asks for the address, opens the socket, streams
// speech the speech server itself spoke, and gets the words back through Pi's bridge. The page's recorder (`Dictation`)
// runs too, on a stand-in microphone. The cases that need the speech server are skipped where none answers.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Host } from "@earendil-works/chord";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { silence, TARGET_RATE, toPcm16 } from "../audio.ts";
import { isCommand } from "../bridge.ts";
import { DictationService, LISTEN_PATH } from "../contract.ts";
import { Dictation, type Phase, type Problem } from "../dictation.ts";
import { readSpeech } from "../speech-config.ts";
import { fakeSpeech, listen, type Message, restoreEnv, setEnv, signedIn } from "./server-kit.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIRST = "Please remind me to water the plants on Friday morning.";
const SECOND = "Then send the report to the whole team.";

const speech = await readSpeech();
const answering =
	speech !== undefined &&
	(await fetch(`${speech.url}/health`).then(
		(response) => response.ok,
		() => false,
	));
const needsSpeech = answering ? false : "no speech server answers";

type Asking = Ctx<PiRoamPrincipal>;
type Service = Awaited<ReturnType<typeof serviceOf>>;
type Audio = { readonly samples: Float32Array; readonly rate: number };

let t: TestServer;
let client: Host<PiRoamPrincipal>;
let folder: string;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "dictate-e2e-"));
	t = await testServer({ plugins: [ROOT] }, context);
	client = await signedIn(t, await owner(t, context));
});
after(async () => {
	await client?.close(context);
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

describe("the listening socket", () => {
	it("gives back what was said to a signed-in person, on an address that works once", {
		skip: needsSpeech,
	}, async (test) => {
		const url = await address();
		assert.ok(url.startsWith(`${LISTEN_PATH}?`), "an address of the listening socket");
		const listening = listen(t, url);
		await listening.until(() => listening.messages.some(({ type }) => type === "ready"));
		const { samples, rate } = await spoken(FIRST);
		const pcm = toPcm16(samples, rate);
		for (let at = 0; at < pcm.length; at += 3200) listening.socket.send(pcm.slice(at, at + 3200));
		for (const frame of silence(1.5)) listening.socket.send(frame);
		// Answered after all the audio before it was heard.
		listening.socket.send(JSON.stringify({ type: "vad", silence: 0.8 }));
		const count = (type: string) => listening.messages.filter((message) => message.type === type).length;
		await listening.until(() => count("vad") === 1 && count("final") === count("speech_end"));
		const transcript = textOf(listening.messages);
		test.diagnostic(`said: ${FIRST}`);
		test.diagnostic(`got: ${transcript}`);
		assert.match(transcript, /water the plants on Friday morning/i);
		listening.socket.close();
		await listening.closed;

		const again = listen(t, url);
		await again.closed;
		assert.equal(again.messages.length, 0, "the address was used up");
	});

	it("refuses a request without an address of its own", async () => {
		const listening = listen(t, LISTEN_PATH);
		await listening.closed;
		assert.equal(listening.messages.length, 0);
	});

	it("holds four dictations of one person at once, and one more once one ends", { skip: needsSpeech }, async () => {
		const held: ReturnType<typeof listen>[] = [];
		for (let i = 0; i < 4; i++) {
			const listening = listen(t, await address());
			await listening.until(() => listening.messages.length > 0);
			held.push(listening);
		}
		const fifth = listen(t, await address());
		assert.deepEqual(await fifth.closed, { code: 1008, reason: "Too many dictations" });
		for (const listening of held) listening.socket.close();
		await Promise.all(held.map((listening) => listening.closed));
		const next = listen(t, await address());
		await next.until(() => next.messages.some(({ type }) => type === "ready"));
		next.socket.close();
		await next.closed;
	});

	it("passes on only the page's reset and pause settings", () => {
		assert.ok(isCommand('{"type":"reset"}') && isCommand('{"type":"vad","silence":0.8}'));
		for (const text of ['{"type":"speak"}', "null", "7", "not json"]) assert.equal(isCommand(text), false, text);
	});
});

describe("the reading socket", () => {
	it("says a sentence, which the listening socket understands, and stops when told", {
		skip: needsSpeech,
	}, async (test) => {
		const session = await t.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: (await owner(t, context)).person } as const;
			const spec = { workspace: await things.pi({}, ctx), name: "Talk", input: {}, by };
			return sessionOf((await makeWorkspace(things, SessionWorkspace, spec, ctx)).workspace);
		}, context);
		const service = <T>(ask: (held: Service, ctx: Asking) => Promise<T>) =>
			client.root(async (ctx) => ask(await ctx.get(DictationService, {}), ctx), context);
		const voices = await service((held, ctx) => held.voices({}, ctx));
		assert.ok(voices !== null && voices.engines.length > 0);
		const reading = listen(t, (await service((held, ctx) => held.speakAddress({ session }, ctx))).url);
		const done = () => reading.messages.filter(({ type }) => type === "done");
		const say = (id: string, text: string) =>
			reading.socket.send(
				JSON.stringify({ type: "speak", id, text, voice: voices.voice, language: null, speed: 1 }),
			);
		await reading.until(() => reading.messages.length > 0);
		say("1", FIRST);
		await reading.until(() => done().length === 1);
		const { sampleRate = 0 } = reading.messages.find(({ type }) => type === "start") ?? {};
		const samples = reading.audio.flatMap((piece) => [...new Int16Array(piece.slice(2).buffer)]);
		test.diagnostic(`${samples.length / sampleRate} s of audio in ${reading.audio.length} pieces`);
		const microphone = listen(t, await address());
		await microphone.until(() => microphone.messages.length > 0);
		const pcm = toPcm16(
			Float32Array.from(samples, (sample) => sample / 0x80_00),
			sampleRate,
		);
		for (let at = 0; at < pcm.length; at += 3200) microphone.socket.send(pcm.slice(at, at + 3200));
		for (const frame of silence(1.5)) microphone.socket.send(frame);
		await microphone.until(() => /Friday morning/i.test(textOf(microphone.messages)));
		microphone.socket.close();
		say("2", "Nobody hears this.");
		say("3", "Nor this.");
		reading.socket.send(JSON.stringify({ type: "cancel" }));
		await reading.until(() => done().length === 3);
		assert.equal(done().at(-1)?.cancelled, true);
		reading.socket.close();
		await reading.closed;
	});
});

describe("without a usable speech service", () => {
	let refusing: Awaited<ReturnType<typeof fakeSpeech>>;
	before(async () => {
		refusing = await fakeSpeech("right");
	});
	after(async () => {
		restoreEnv();
		await refusing.close();
	});

	for (const [name, env, closed] of [
		["no config file", undefined, { code: 1013, reason: "No speech service configured" }],
		["a config without a token", "SPEECH_URL=http://127.0.0.1:1", { code: 1013 }],
		["nothing at the address", "VOICE_TOKEN=x\nSPEECH_URL=http://127.0.0.1:1", { code: 1011 }],
		["a wrong token", "wrong", { code: 1011 }],
	] as const) {
		it(`closes the socket: ${name}`, async () => {
			await setEnv(folder, env === "wrong" ? refusing.env.replace("right", env) : env);
			const listening = listen(t, await address());
			const got = await listening.closed;
			assert.equal(got.code, closed.code);
			assert.equal(got.reason, closed.code === 1011 ? "Speech service closed" : "No speech service configured");
			assert.equal(listening.messages.length, 0);
		});
	}

	it("has the page's recorder say so and stop", async () => {
		await setEnv(folder, undefined);
		const microphone = fakeMicrophone();
		try {
			const page = recorder();
			await page.dictation.start();
			await page.until("idle");
			assert.deepEqual(page.problems, ["noService"]);
			assert.ok(microphone.released(), "the microphone is let go");
		} finally {
			microphone.restore();
		}
	});
});

describe("the page's recorder", () => {
	before(() => restoreEnv());

	it("writes each utterance, also the last one when stopped right after it", { skip: needsSpeech }, async (test) => {
		const [first, second] = [await spoken(FIRST), await spoken(SECOND)];
		const microphone = fakeMicrophone();
		try {
			const page = recorder();
			await page.dictation.start();
			await page.until("listening");
			microphone.hear(first);
			microphone.hear({ samples: new Float32Array(TARGET_RATE * 1.5), rate: TARGET_RATE });
			microphone.hear(second);
			// Stopped before the service has answered anything about either.
			page.dictation.stop();
			await page.until("idle");
			assert.ok(microphone.released(), "the microphone is let go");
			test.diagnostic(`said: ${FIRST} / ${SECOND}`);
			test.diagnostic(`written: ${JSON.stringify(page.texts)}`);
			assert.equal(page.texts.length, 2);
			assert.match(page.texts[0]!, /water the plants on Friday morning/i);
			assert.match(page.texts[1]!, /send the report to the whole team/i);
			assert.deepEqual(page.problems, []);
		} finally {
			microphone.restore();
		}
	});
});

const serviceOf = (ctx: Asking) => ctx.get(DictationService, {});

/** A new single-use address for the signed-in person. */
function address(): Promise<string> {
	return client.root(
		async (ctx) => (await (await ctx.get(DictationService, {})).address({}, ctx)).url,
		context,
	) as Promise<string>;
}

function textOf(messages: readonly Message[]): string {
	return messages.flatMap((message) => (message.type === "final" && message.text ? [message.text] : [])).join(" ");
}

/** `text` as the speech server speaks it: the samples of its WAV answer. */
async function spoken(text: string): Promise<Audio> {
	const response = await fetch(`${speech!.url}/speak`, {
		method: "POST",
		headers: { authorization: `Bearer ${speech!.token}`, "content-type": "application/json" },
		body: JSON.stringify({ text }),
	});
	assert.equal(response.status, 200, "the speech server speaks");
	const wav = Buffer.from(await response.arrayBuffer());
	let rate = 0;
	for (let at = 12; at + 8 <= wav.length; at += 8 + wav.readUInt32LE(at + 4)) {
		const chunk = wav.toString("ascii", at, at + 4);
		if (chunk === "fmt ") rate = wav.readUInt32LE(at + 12);
		if (chunk === "data") {
			const length = Math.min(wav.readUInt32LE(at + 4), wav.length - at - 8) / 2;
			const samples = Float32Array.from({ length }, (_, i) => wav.readInt16LE(at + 8 + i * 2) / 0x80_00);
			return { samples, rate };
		}
	}
	throw new Error("no audio in the speech server's answer");
}

type Processing = {
	readonly inputBuffer: { readonly sampleRate: number; readonly getChannelData: (channel: number) => Float32Array };
};
type Processor = {
	onaudioprocess: ((event: Processing) => void) | null;
	readonly connect: () => void;
	readonly disconnect: () => void;
};

/** The browser's microphone and audio graph as far as the recorder uses them, fed by `hear`. */
function fakeMicrophone() {
	let processor: Processor | undefined;
	let released = false;
	class Context {
		destination = {};
		async resume() {}
		async close() {}
		createMediaStreamSource() {
			return { connect() {} };
		}
		createScriptProcessor(): Processor {
			processor = { onaudioprocess: null, connect() {}, disconnect() {} };
			return processor;
		}
	}
	const track = {
		stop: () => {
			released = true;
		},
	};
	const fakes = {
		AudioContext: Context,
		location: { origin: `http://127.0.0.1:${t.port}` },
	};
	Object.assign(globalThis, fakes);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia: async () => ({ getTracks: () => [track] }) },
	});
	return {
		released: () => released,
		hear({ samples, rate }: Audio) {
			for (let at = 0; at < samples.length; at += 4096) {
				const data = samples.slice(at, at + 4096);
				processor?.onaudioprocess?.({ inputBuffer: { sampleRate: rate, getChannelData: () => data } });
			}
		},
		restore() {
			for (const name of Object.keys(fakes)) delete (globalThis as Record<string, unknown>)[name];
			delete (navigator as unknown as Record<string, unknown>).mediaDevices;
		},
	};
}

/** A `Dictation` as the button makes it, with what it told it. */
function recorder() {
	const texts: string[] = [];
	const problems: Problem[] = [];
	let changed = () => {};
	const dictation = new Dictation({
		address,
		onText: (text) => texts.push(text),
		onPhase: () => changed(),
		onProblem: (problem) => problem !== undefined && problems.push(problem),
	});
	const until = (phase: Phase) =>
		new Promise<void>((resolve) => {
			changed = () => dictation.phase === phase && resolve();
			changed();
		});
	return { dictation, texts, problems, until };
}
