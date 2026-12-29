// The helpers of a chat in a factory's project, on a real server with the scripted model: the chat starts them and hears
// from them, and what writes or runs is closed to them as to it. The guard alone keeps that so.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { type SessionId, type TypedPath, until } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { callsAnswer, ROOT_CONVERSATION, within } from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { CLOSED, chatIn, isKeptAsAChat, projectWithAFactory, script } from "./in-a-project.ts";
import { resultsOf, type Step, textOf, World } from "./kit.ts";

let world: World;
let folder: string;
beforeEach(async () => {
	world = await World.open();
	folder = join(world.clones, "shop");
	mkdirSync(folder);
	writeFileSync(join(folder, "cart.py"), "TOTAL = 0\n");
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const location = () => ({ machine: world.machine, folder: folder as TypedPath });

/** A chat in a factory's project. */
async function chat(steps: readonly Step[]): Promise<SessionId> {
	const { workspace } = await projectWithAFactory(world, location());
	return chatIn(world, workspace, location(), await world.model(steps));
}

/** A helper's tool as a script calls it. */
const call = (verb: string, input: object) => `await tools.pi__subagents__tools__${verb}(${JSON.stringify(input)})`;

/** The chat's conversation, or a helper's, once `done` passes on it. */
function conversation(session: SessionId, key: ConversationKey, done: (view: ConversationView) => boolean) {
	return world.as(async (ctx) => {
		const feed = await ctx.get(AgentConversation, { session, conversation: key });
		const passes = (view: unknown) => view !== null && done(view as ConversationView);
		const view = await until(feed.view!, passes, within("the conversation", ctx));
		return (view as ConversationView).entries;
	});
}

/** What the first script of `session` returned. */
async function returned(session: SessionId) {
	const entries = await conversation(session, ROOT_CONVERSATION, ({ entries }) => resultsOf(entries).length > 0);
	const [said] = resultsOf(entries);
	assert.match(said!, /^Script completed/);
	return JSON.parse(said!.slice(said!.indexOf("Output:\n") + "Output:\n".length));
}

describe("the helpers of a chat in a factory's project", () => {
	it("are started, written to, asked, changed, stopped and listed, and report to it", async () => {
		const reader = await world.model(["It starts at 0.", "Nothing reads it."]);
		const searcher = await world.model(["Nothing else names it."]);
		const name = "reader";
		const calls = [
			call("spawn", { name, task: "Read cart.py.", model: reader, wait: true }),
			call("send", { to: name, message: "Who reads it?", wait: true }),
			call("answer", { name }),
			call("update", { name, tools: ["read"] }),
			call("stop", { name, archive: true }),
			call("list", { archived: true }),
			call("spawn", { name: "searcher", task: "Search.", model: searcher }),
		];

		const session = await chat([script(`return [${calls.join(", ")}];`), "Done."]);

		const [first, second, latest, updated, stopped, listed] = await returned(session);
		assert.deepEqual(
			[first.text, second.text, latest.text],
			["It starts at 0.", "Nothing reads it.", "Nothing reads it."],
		);
		assert.deepEqual([updated.updated, stopped.stopped], [true, true]);
		assert.deepEqual([listed.agents[0].name, listed.agents[0].archived], [name, true]);
		await conversation(session, ROOT_CONVERSATION, ({ entries }) =>
			entries.some((entry) => entry.kind !== "pi.tool-result" && textOf(entry).includes("Nothing else names it.")),
		);
	});

	it("hand in an answer that has a form", async () => {
		const reader = await world.model([{ tool: "reply", input: { total: 0 } }, "Done."]);
		const schema = { type: "object", properties: { total: { type: "number" } }, required: ["total"] };
		const spawn = call("spawn", { name: "reader", task: "Read cart.py.", model: reader, once: true, schema });

		const session = await chat([script(`return ${spawn};`), "Done."]);

		assert.deepEqual(await returned(session), { result: { total: 0 } });
	});

	it("are refused what writes or runs, however they were started, and are known as a chat's", async () => {
		const elsewhere = join(world.clones, "elsewhere");
		mkdirSync(elsewhere);
		const command = `echo no > ${join(folder, "no.txt")}`;
		const edit = { path: join(folder, "cart.py"), edits: [{ oldText: "0", newText: "1" }] };
		const tries = callsAnswer([
			{ tool: "bash", args: { command } },
			{ tool: "write", args: { path: "no.txt", content: "no" } },
			{ tool: "edit", args: edit },
			{ tool: "codemode", args: { code: `return await tools.bash(${JSON.stringify({ command })});` } },
		]);
		// Twice: a copy of the chat's conversation holds an answer already, so it begins with the second.
		const model = await world.model([tries, tries, "Done."]);
		const ways = [
			{ name: "like-the-chat" },
			{ name: "with-other-tools", tools: ["bash", "write", "edit"] },
			{ name: "elsewhere", location: { folder: elsewhere } },
			{ name: "with-a-copy", context: "fork" },
		];
		const spawns = ways.map((way) => call("spawn", { ...way, task: "Write no.txt.", model, wait: true }));
		const list = "(await tools.pi__subagents__tools__list({})).agents";
		// The chat says something first: before its first turn there is nothing to copy.
		const code = `${spawns.join("; ")}; return ${list};`;
		const session = await chat(["Hello.", script(code), "Done."]);
		await conversation(
			session,
			ROOT_CONVERSATION,
			({ entries, docs }) =>
				entries.some((entry) => textOf(entry) === "Hello.") && docs["pi.live"]?.run === undefined,
		);

		await world.say(session, "Go on.");

		const helpers: { name: string; conversation: ConversationKey }[] = await returned(session);
		assert.deepEqual(new Set(helpers.map(({ name }) => name)), new Set(ways.map(({ name }) => name)));
		for (const { name, conversation: key } of helpers) {
			const entries = await conversation(session, key, ({ entries }) => resultsOf(entries).length >= 4);
			for (const said of resultsOf(entries)) assert.match(said, CLOSED, name);
			// What a worker started anew goes by while the server doesn't answer yet.
			assert.equal(await isKeptAsAChat(entries), true, name);
			assert.equal(
				entries.some((entry) => textOf(entry) === "Hello."),
				name === "with-a-copy",
				name,
			);
		}
		assert.deepEqual(
			[folder, elsewhere].map((each) => existsSync(join(each, "no.txt"))),
			[false, false],
		);
		assert.equal(readFileSync(join(folder, "cart.py"), "utf8"), "TOTAL = 0\n");
	});
});
