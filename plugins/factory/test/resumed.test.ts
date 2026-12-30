// A session that Pi's restart finds under way: what it was told stands, and one whose work is given up asks nobody
// anything any more.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Request, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { ASK_TOOL } from "../../inbox/contract.ts";
import type { FactoryId } from "../contract.ts";
import { issue, nothing, type Step, start, startThatAsks, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	await world?.close();
});

const ASKING = { question: "Which licence?", why: "It has none.", choices: ["MIT"] };
const QUESTION: Step = {
	tool: "codemode",
	input: { code: `return await tools.${ASK_TOOL}(${JSON.stringify(ASKING)})` },
};

/** A factory with one agent under way whose model takes `steps`. */
async function working(steps: readonly Step[]): Promise<{ factory: FactoryId; session: SessionId }> {
	const factory = await world.factory(steps);
	mkdirSync(`${world.clones}/7`);
	const item = issue();
	world.says(
		{ answer: { ...nothing, items: [item], actions: [startThatAsks(item, { folder: `${world.clones}/7` })] } },
		{ answer: { ...nothing, items: [item] } },
	);
	await world.only(factory, "code");
	const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
	return { factory, session: line!.building! };
}

/** Changes what the store has, as another version or a crash may have left it, and starts Pi again. */
async function restartedWith(sql: string): Promise<void> {
	const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
	await store.exec(sql);
	await store.close();
	await world.restart();
}

/** Its first messages: what Factory told it. */
const toldIn = async (session: SessionId) => {
	const entries = await world.transcript(session, "what it was told", (now) =>
		now.some((entry) => textOf(entry).includes("## The work")),
	);
	return entries.filter((entry) => textOf(entry).includes("## The work")).length;
};

describe("a session that Pi's restart finds under way", () => {
	it("is told nothing again, and the sets it was given stay as they are", async () => {
		const { factory, session } = await working([{ tool: "bash", input: { command: "sleep 6" } }, "Done."]);
		await world.transcript(session, "its call", (now) => now.some(({ kind }) => kind === "pi.assistant"));
		await world.restart();
		const [run] = (await world.told(1)) as { ended: string }[];
		assert.equal(run!.ended, "finished");
		assert.equal(await toldIn(session), 1);
		assert.equal(world.engine.linked.length, 1);
		assert.equal((await world.run(factory, "code", "the loop", () => true)).failure, null);
		assert.deepEqual(world.server.errors, []);
	});

	it("goes on where it waits for an answer", async () => {
		const { factory, session } = await working([QUESTION, "I wait.", "MIT it is."]);
		await world.board(factory, "its question", ([row]) => row?.waits === "answer");
		await world.restart();
		const [card] = await world.cards(1);
		await world.as(async (ctx) => {
			await (await ctx.get(Request, { request: card!.request })).answer!({ answer: { text: "MIT" } }, ctx);
		});
		await world.transcript(session, "its last words", (now) => now.some((entry) => textOf(entry) === "MIT it is."));
		const [run] = (await world.told(1)) as { ended: string }[];
		assert.equal(run!.ended, "finished");
		assert.deepEqual(world.server.errors, []);
	});

	// An earlier version held work up where a skill was missing, also one whose session was made and not told yet.
	it("is told at the next look where its line says that it waits for a skill", async () => {
		world.engine.machineRoom = { kind: "full", of: "disk", text: "1 GB of disk free" };
		const factory = await world.factory(["Done."]);
		const model = await world.with(
			factory,
			async (held, ctx) => (await until(held.settings!, () => true, ctx)).model,
		);
		const made = await world.session(model!);
		mkdirSync(`${world.clones}/7`);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: `${world.clones}/7` })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		await world.board(factory, "the wait", ([row]) => row?.waits === "busy");

		world.engine.machineRoom = { kind: "free" };
		await restartedWith(`
			UPDATE "souliane.factory.store:souliane.factory.sessions" SET "session" = '${made}';
			UPDATE "souliane.factory.store:souliane.factory.items" SET "waits" = 'skills', "busy" = 'It is missing.';`);
		const [run] = (await world.told(1)) as { ended: string }[];
		assert.equal(run!.ended, "finished");
		assert.equal(await toldIn(made), 1);
		assert.equal(world.engine.linked.length, 1);
	});
});

describe("the question of an agent whose work is given up", () => {
	// Somebody has its session open, so it stays in the lists: of one that is put away Pi itself closes what it asked.
	it("leaves the Inbox when its agent is stopped, and tells it nothing", async () => {
		const { factory, session } = await working([QUESTION, "I wait."]);
		const leave = await world.enter(session);
		await world.board(factory, "its question", ([row]) => row?.waits === "answer");
		await world.cards(1);
		const item = issue({ state: "stuck" });
		world.says({ answer: { ...nothing, items: [item], actions: [{ type: "stop", key: item.key }] } });
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
		await world.cards(0);
		assert.equal(await world.stateOf(session), "live");
		const said = (await world.transcript(session, "its words", () => true)).map(textOf);
		assert.equal(said.at(-1), "I wait.");
		await leave();
	});

	it("leaves it when its session can't be run", async () => {
		const { factory, session } = await working([QUESTION, "I wait."]);
		await world.board(factory, "its question", ([row]) => row?.waits === "answer");
		// The person it works for is no longer here.
		await restartedWith(`UPDATE "souliane.factory.store:souliane.factory.factories" SET "person" = '${world.pi}'`);
		const leave = await world.enter(session);
		const { failure } = await world.run(factory, "code", "why it was given up", (run) => run.failure !== null);
		assert.match(failure!.text, /^A session could not be run: The person this works for is gone/);
		await world.cards(0);
		assert.equal(await world.stateOf(session), "live");
		await leave();
	});
});
