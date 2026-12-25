// A session that Pi's restart finds under way: what it was told stands, whatever has gone since, and one whose work is given
// up asks nobody anything any more.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Request, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { ASK_TOOL } from "../../inbox/contract.ts";
import type { FactoryId } from "../contract.ts";
import { Trouble } from "../engine/trouble.ts";
import type { SkillName } from "../steps.ts";
import { issue, nothing, type Step, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	await world?.close();
});

const COMMIT = "a".repeat(40);
const GONE = "The required skill style can't be loaded: no set has it.";
const ASKING = { question: "Which licence?", why: "It has none.", choices: ["MIT"] };
const QUESTION: Step = {
	tool: "codemode",
	input: { code: `return await tools.${ASK_TOOL}(${JSON.stringify(ASKING)})` },
};

/** A factory whose coding always reads the skill `style`, with one agent under way whose model takes `steps`. */
async function working(steps: readonly Step[]): Promise<{ factory: FactoryId; session: SessionId }> {
	// There a person is asked at once.
	world.engine.isPublic = steps.includes(QUESTION);
	const factory = await world.factory(steps);
	const style = { name: "style", description: "s", requires: [], paths: [], path: "style/SKILL.md", tree: "t" };
	world.engine.skillSet = { commit: COMMIT, skills: [{ ...style, problem: null }] };
	const skills = ["style" as SkillName];
	await world.with(factory, async (held, ctx) => {
		await held.addSkillSet!({ repository: "acme/skills" }, ctx);
		await until(held.skillSets!, ([set]) => set?.commit === COMMIT, within("the set", ctx));
		await held.changeStep!({ step: "code", skills }, ctx);
	});
	mkdirSync(`${world.clones}/7`);
	const item = issue();
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder: `${world.clones}/7` })] } },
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

describe("a skill that is gone when Pi starts again", () => {
	it("costs an agent at work nothing: it was told what it says", async () => {
		const { factory, session } = await working([{ tool: "bash", input: { command: "sleep 6" } }, "Done."]);
		await world.transcript(session, "its call", (now) => now.some(({ kind }) => kind === "pi.assistant"));
		world.engine.given = new Trouble(GONE);
		await world.restart();
		const [run] = (await world.told(1)) as { ended: string }[];
		assert.equal(run!.ended, "finished");
		assert.equal(await toldIn(session), 1);
		assert.equal((await world.run(factory, "code", "the loop", () => true)).failure, null);
		assert.deepEqual(world.server.errors, []);
	});

	it("costs one that waits for an answer nothing: the answer reaches it, and it goes on", async () => {
		const { factory, session } = await working([QUESTION, "I wait.", "MIT it is."]);
		await world.board(factory, "its question", ([row]) => row?.waits === "answer");
		world.engine.given = new Trouble(GONE);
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

	it("is no failed try of one that was made and not told yet: it waits, and is told once the skill is there", async () => {
		world.engine.given = new Trouble(GONE);
		const factory = await world.factory(["Done."]);
		const model = await world.with(
			factory,
			async (held, ctx) => (await until(held.settings!, () => true, ctx)).model,
		);
		const made = await world.session(model!);
		await world.with(factory, (held, ctx) => held.changeStep!({ step: "code", skills: ["style" as SkillName] }, ctx));
		mkdirSync(`${world.clones}/7`);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: `${world.clones}/7` })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		await world.board(factory, "the wait", ([row]) => row?.waits === "skills");

		// Pi went down just after the session was made.
		await restartedWith(`
			UPDATE "souliane.factory.store:souliane.factory.sessions" SET "session" = '${made}';
			UPDATE "souliane.factory.store:souliane.factory.skill-waits" SET "until" = 1;`);
		await world.board(factory, "the same wait", ([row]) => row?.waits === "skills");
		assert.deepEqual(
			world.asked().flatMap(({ input }) => input.runs),
			[],
			"no try is told",
		);
		world.engine.given = [];
		await restartedWith(`UPDATE "souliane.factory.store:souliane.factory.skill-waits" SET "until" = 1`);
		const [run] = (await world.told(1)) as { ended: string }[];
		assert.equal(run!.ended, "finished");
		assert.equal(await toldIn(made), 1);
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
