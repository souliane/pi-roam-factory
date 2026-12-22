// The reading socket on a real server, with a stand-in speech service: who may have a conversation read to them, what of
// a page's frames reaches the service and what comes back, the limits, and the service missing.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Host } from "@earendil-works/chord";
import {
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { askedOf } from "../bridge.ts";
import { DictationService, SPEAK_MAX, SPEAK_PATH } from "../contract.ts";
import { fakeSpeech, listen, restoreEnv, setEnv, signedIn } from "./server-kit.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TOKEN = "the-token-no-page-may-see";
const PLAIN = { voice: null, language: null, speed: 1 };

let t: TestServer;
let folder: string;
let speech: Awaited<ReturnType<typeof fakeSpeech>>;
let boss: PagePerson;
let ann: PagePerson;
let session: SessionId;
let bossPage: Host<PiRoamPrincipal>;
let annPage: Host<PiRoamPrincipal>;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "reading-"));
	speech = await fakeSpeech(TOKEN);
	t = await testServer({ plugins: [ROOT] }, context);
	boss = await owner(t, context);
	ann = await person(t, { name: "Ann" }, context);
	session = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: boss.person } as const;
		const spec = { workspace: await things.pi({}, ctx), name: "Talk", input: {}, by };
		return sessionOf((await makeWorkspace(things, SessionWorkspace, spec, ctx)).workspace);
	}, context);
	[bossPage, annPage] = await Promise.all([signedIn(t, boss), signedIn(t, ann)]);
});
beforeEach(async () => {
	speech.heard.length = 0;
	speech.refused.length = 0;
	speech.slow = false;
	await setEnv(folder, speech.env);
});
after(async () => {
	restoreEnv();
	await bossPage?.close(context);
	await annPage?.close(context);
	await t?.close(context);
	await speech?.close();
	await rm(folder, { recursive: true, force: true });
});

/** The reading socket of `session` for the person of `page`, as their page opens it. */
async function read(page = bossPage, of = session) {
	const address = (await page.root(
		async (ctx) => (await (await ctx.get(DictationService, {})).speakAddress({ session: of }, ctx)).url,
		context,
	)) as string;
	return { address, ...listen(t, address) };
}

/** One that is ready. */
async function ready(page = bossPage) {
	const reading = await read(page);
	await reading.until(() => reading.messages.some(({ type }) => type === "ready"));
	const count = (type: string) => reading.messages.filter((message) => message.type === type).length;
	const say = (id: string, text: string, manner: object = PLAIN) =>
		reading.socket.send(JSON.stringify({ type: "speak", id, text, ...manner }));
	return { ...reading, count, say };
}

const frames = () => speech.heard.map(({ frame }) => frame);

describe("the reading socket", () => {
	it("has a sentence said as asked and gives the audio back; the token never reaches the page", async () => {
		const reading = await ready();
		assert.ok(reading.address.startsWith(`${SPEAK_PATH}/${session}?`));
		reading.say("1", "Hello there.", { voice: "one-A", language: "en", speed: 1.5 });
		reading.say("2", "Again.");
		await reading.until(() => reading.count("done") === 2);
		assert.deepEqual(speech.heard, [
			{
				path: "/speak/stream",
				frame: { type: "speak", id: "1", text: "Hello there.", voice: "one-A", language: "en", speed: 1.5 },
			},
			{ path: "/speak/stream", frame: { type: "speak", id: "2", text: "Again.", speed: 1 } },
		]);
		assert.deepEqual([...reading.audio[0]!], [1, "1".charCodeAt(0), 1, 0, 2, 0]);
		assert.equal(reading.audio.length, 2);
		const seen = JSON.stringify([reading.address, reading.messages, await offered()]);
		assert.ok(!seen.includes(TOKEN) && !seen.includes("127.0.0.1"), seen);
		reading.socket.close();
		await reading.closed;
	});

	it("works once per address, and not without one", async () => {
		const reading = await ready();
		reading.socket.close();
		await reading.closed;
		for (const path of [reading.address, `${SPEAK_PATH}/${session}`]) {
			const again = listen(t, path);
			await again.closed;
			assert.equal(again.messages.length, 0);
		}
	});

	it("gives up what is asked for when the page wants silence, and when the page goes", async () => {
		speech.slow = true;
		const reading = await ready();
		reading.say("1", "One.");
		reading.say("2", "Two.");
		reading.socket.send(JSON.stringify({ type: "cancel", id: "anything else is dropped" }));
		await reading.until(() => reading.count("done") === 2);
		assert.equal(reading.audio.length, 0);
		assert.deepEqual(frames().at(-1), { type: "cancel" });
		assert.equal(speech.open.size, 1);
		reading.socket.close();
		await reading.closed;
		await eventually(() => speech.open.size === 0);
	});

	it("passes on nothing but sentences and silence", async () => {
		for (const frame of [
			{ type: "speak", id: "1", text: "", ...PLAIN },
			{ type: "speak", id: "1", text: "x".repeat(SPEAK_MAX + 1), ...PLAIN },
			{ type: "speak", id: "one", text: "Hello.", ...PLAIN },
			{ type: "speak", id: "1", text: "Hello.", voice: "a b", language: null, speed: 1 },
			{ type: "speak", id: "1", text: "Hello.", voice: null, language: null, speed: 9 },
			{ type: "speak", id: "1", text: "Hello.", ...PLAIN, engine: "one" },
			{ type: "reset" },
			null,
			7,
		])
			assert.equal(askedOf(JSON.stringify(frame)), undefined, JSON.stringify(frame));
		assert.equal(askedOf("not json"), undefined);
		const reading = await ready();
		reading.socket.send("not json");
		reading.socket.send(new Uint8Array([1, 2, 3]));
		reading.say("1", "x".repeat(SPEAK_MAX + 1));
		reading.say("2", "x".repeat(SPEAK_MAX));
		await reading.until(() => reading.count("done") === 1);
		assert.deepEqual(
			frames().map(({ id }) => id),
			["2"],
		);
		reading.socket.close();
		await reading.closed;
	});

	it("closes on a page that asks for too much at once", async () => {
		speech.slow = true;
		const reading = await ready();
		for (let id = 1; id <= 17; id++) reading.say(String(id), "More.");
		assert.deepEqual(await reading.closed, { code: 1008, reason: "Too much at once" });
		assert.equal(speech.heard.length, 16);
	});

	it("holds four readings of one person at once, and one more once one ends", async () => {
		const held: Awaited<ReturnType<typeof ready>>[] = [];
		for (let i = 0; i < 4; i++) held.push(await ready());
		assert.deepEqual(await (await read()).closed, { code: 1008, reason: "Too many readings" });
		held[0]!.socket.close();
		await held[0]!.closed;
		held.push(await ready());
		for (const reading of held) reading.socket.close();
		await Promise.all(held.map((reading) => reading.closed));
	});

	it("doesn't count a page that left before it was let in", async () => {
		for (let i = 0; i < 6; i++) {
			const { socket, closed } = await read();
			socket.addEventListener("open", () => socket.close());
			await closed;
		}
		const reading = await ready();
		reading.socket.close();
		await reading.closed;
		assert.deepEqual(t.errors, []);
	});
});

describe("who may have a conversation read to them", () => {
	const denied = { code: 1008, reason: "Not yours to read" };
	/** The owner lets Ann see the session, or no longer. */
	const share = (shared: boolean) =>
		bossPage.root(async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace: session }), "share")!;
			const party = { kind: "person", person: ann.person } as const;
			if (shared) await place.setRole({ party, role: "viewer" }, ctx);
			else await place.unsetRole({ party }, ctx);
		}, context);

	it("only those who may read it, and no longer once they may not", async () => {
		const before = speech.connections;
		assert.deepEqual(await (await read(annPage)).closed, denied);
		assert.equal(speech.connections, before, "the speech service isn't even asked");
		await share(true);
		const reading = await ready(annPage);
		reading.say("1", "For Ann too.");
		await reading.until(() => reading.count("done") === 1);
		await share(false);
		assert.deepEqual(await reading.closed, denied);
		assert.deepEqual(await (await read(annPage)).closed, denied);
	});

	it("nobody, of something that is no session", async () => {
		assert.deepEqual(await (await read(bossPage, "nothing" as SessionId)).closed, denied);
	});
});

describe("which page reads", () => {
	it("is the one the person used last, for all their pages and nobody else's", async () => {
		const secondPage = await signedIn(t, boss);
		try {
			const readerOn = (page: Host<PiRoamPrincipal>, expected: string | null) =>
				page.root(async (ctx) => {
					const service = await ctx.get(DictationService, {});
					await until(service.reader, (reader) => reader === expected, within(`reader ${expected}`, ctx));
				}, context);
			// Held as a page holds it, so it stays between the calls.
			await bossPage.root(async (ctx) => {
				const service = await ctx.get(DictationService, {});
				await service.readHere({ page: "first" }, ctx);
				await readerOn(secondPage, "first");
				await secondPage.root(
					async (other) => (await other.get(DictationService, {})).readHere({ page: "second" }, other),
					context,
				);
				await until(service.reader, (reader) => reader === "second", within("the second page", ctx));
				await readerOn(annPage, null);
				assert.equal(service.reader.value, "second");
			}, context);
		} finally {
			await secondPage.close(context);
		}
	});
});

describe("the voices and the sample", () => {
	it("come from the speech service, the sample in words of the server's own", async () => {
		const voices = await offered();
		assert.deepEqual(voices, {
			voice: "one-A",
			engines: [{ name: "One", voices: [{ id: "one-A", name: "Ann" }], languages: [{ id: "en", name: "English" }] }],
		});
		assert.deepEqual(await sampled({ voice: "one-A", language: "de", speed: 1.25 }), "RIFF");
		const [{ path, frame }] = speech.heard as [(typeof speech.heard)[number]];
		assert.equal(path, "/speak");
		assert.match(String(frame.text), /^Deutsch\. .*20\d\d\.$/);
		assert.deepEqual({ ...frame, text: "" }, { text: "", voice: "one-A", language: "de", speed: 1.25 });
	});
});

describe("without a usable speech service", () => {
	for (const [name, env, code] of [
		["no config file", undefined, 1013],
		["nothing at the address", "VOICE_TOKEN=x\nSPEECH_URL=http://127.0.0.1:1", 1011],
		["a wrong token", "wrong", 1011],
	] as const) {
		it(`closes the socket and offers no voices: ${name}`, async () => {
			await setEnv(folder, env === "wrong" ? speech.env.replace(TOKEN, "wrong") : env);
			const reading = await read();
			assert.equal((await reading.closed).code, code);
			assert.equal(reading.messages.length, 0);
			assert.equal(await offered(), null);
			assert.equal(await sampled(PLAIN), null);
		});
	}

	it("closes the socket when the service goes", async () => {
		const reading = await ready();
		for (const socket of speech.open) socket.terminate();
		assert.deepEqual(await reading.closed, { code: 1011, reason: "Speech service closed" });
	});
});

function offered() {
	return bossPage.root(async (ctx) => (await ctx.get(DictationService, {})).voices({}, ctx), context);
}

/** The sample's file as text; `null` for none. */
function sampled(manner: { voice: string | null; language: string | null; speed: number }) {
	return bossPage.root(async (ctx) => {
		const sample = await (await ctx.get(DictationService, {})).sample(manner, ctx);
		return sample === null ? null : Buffer.from(sample.wav).toString();
	}, context);
}

/** Waits until `done`; the test's timeout is the guard. */
async function eventually(done: () => boolean): Promise<void> {
	while (!done()) await new Promise((resolve) => setTimeout(resolve, 10));
}
