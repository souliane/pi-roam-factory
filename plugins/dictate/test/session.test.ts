// Reading aloud end to end but for the sound: a real session whose (scripted) agent answers a person, the conversation
// as their page follows it, and the reading socket through Pi to a stand-in speech service.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Host } from "@earendil-works/chord";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { DictationService } from "../contract.ts";
import { Reading, type ReadingProblem } from "../reading.ts";
import { Voice } from "../voice.ts";
import { Audio } from "./fakes.ts";
import { fakeSpeech, restoreEnv, setEnv, signedIn } from "./server-kit.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let folder: string;
let speech: Awaited<ReturnType<typeof fakeSpeech>>;
let page: Host<PiRoamPrincipal>;
let session: SessionId;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "reading-session-"));
	speech = await fakeSpeech("token");
	await setEnv(folder, speech.env);
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const boss = await owner(t, context);
	const home = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const script = [
		"An old answer. It was there before.",
		callAnswer("codemode", { code: "return 1" }),
		"All **done**. See [the notes](https://example.com/notes).\n\n```ts\nconst a = 1;\n```\n\nAnything else?",
	];
	const provider = await testModelProvider(t, { workspace: home, by: boss, script }, context);
	session = await t.host.root(async (ctx) => {
		const by = { kind: "person", person: boss.person } as const;
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const spec = { workspace: home, name: "Talk", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, spec, ctx)).workspace);
	}, context);
	page = await signedIn(t, boss);
	Object.assign(globalThis, { AudioContext: Audio, location: { origin: `http://127.0.0.1:${t.port}` } });
});
after(async () => {
	for (const name of ["AudioContext", "location"]) delete (globalThis as Record<string, unknown>)[name];
	restoreEnv();
	await page?.close(context);
	await t?.close(context);
	await speech?.close();
	await rm(folder, { recursive: true, force: true });
});

it("reads what the agent newly says to the person, and none of its code, calls or old answers", async () => {
	await page.root(async (ctx) => {
		const feed = await mainConversation(ctx);
		const send = (text: string) =>
			withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
		const { view } = withTicks(feed, "read")!;
		const answers = (value: unknown) =>
			((value as ConversationView | null)?.entries ?? []).filter(({ kind }) => kind === "pi.assistant").length;
		await until(view, (value) => value !== null, within("the conversation", ctx));
		await send("Hello?");
		await until(view, (value) => answers(value) === 1, within("the old answer", ctx));

		const voice = new Voice();
		voice.unlock();
		const problems: (ReadingProblem | undefined)[] = [];
		const service = await ctx.get(DictationService, {});
		const reading = new Reading({
			voice,
			address: async () => (await service.speakAddress({ session }, ctx)).url,
			manner: () => ({ voice: null, language: null, speed: 1 }),
			onReading: () => {},
			onProblem: (problem) => problems.push(problem),
		});
		const watch = await view.watch(ctx);
		reading.follow(watch.value as ConversationView);
		watch.start(async (call) => {
			if (call.kind === "value") reading.follow(call.value as ConversationView);
		});
		await send("Do it.");
		await until(view, (value) => answers(value) === 3, within("the new answer", ctx));
		const heard: string[] = [];
		const said = () => speech.heard.map(({ frame }) => frame.text);
		// What the service says is heard at once here.
		while (heard.length < 3) {
			await new Promise((resolve) => setTimeout(resolve, 10));
			const sound = Audio.playing[0];
			if (sound === undefined) continue;
			heard.push(String(sound.buffer?.data.length));
			sound.heard();
		}
		assert.deepEqual(said(), ["All done.", "See the notes.", "Anything else?"]);
		assert.ok(problems.every((problem) => problem === undefined));
		await watch.stop();
		reading.end();
	}, context);
});

/** The session's main conversation, as the caller of `ctx` holds it. */
async function mainConversation(ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}
