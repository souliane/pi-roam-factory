// Which of the factory's sessions stand in the list of chats, on a real server: those at work and those that ask a person
// in the session itself. Each other one leaves at once, but never from under somebody who has it open.
import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, beforeEach, it, mock } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { Request, type SessionId, until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import type { Item, Task } from "../engine/shapes.ts";
import { issue, nothing, SHOP, type Step, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	mock.timers.reset();
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

/** A session that works for a moment. */
const BRIEFLY: readonly Step[] = [{ tool: "bash", input: { command: "sleep 2" } }, "Done."];

/** How long after somebody left it a session goes. */
const LEFT_MS = 10 * 60_000;

/** Longer than the store takes to look once more at what could go. */
const LOOKS_MS = 8000;

/** From now on `Date` moves only when told to; timers go on. */
const stopTheClock = () => mock.timers.enable({ apis: ["Date"], now: Date.now() });

/** Its time goes by until it is out of the list. It counts from when the store looks at it, which may be late. */
const goesInTime = (session: SessionId) =>
	comes("the end of its time", async () => {
		mock.timers.tick(LEFT_MS);
		return (await world.stateOf(session)) === "archived";
	});

/** A factory with one issue in a session whose model takes `steps`, and that session. */
async function building(steps: readonly Step[]): Promise<{ factory: FactoryId; session: SessionId }> {
	const factory = await world.factory(steps);
	const item = issue();
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
		{ answer: { ...nothing, items: [{ ...item, state: "proposed" }] } },
	);
	await world.only(factory, "code");
	const [line] = await world.board(factory, "the session", ([row]) => row !== undefined && row.building !== null);
	return { factory, session: line!.building! };
}

it("shows only who works, through a review, two repairs and the merge", { timeout: 240_000 }, async () => {
	const factory = await world.factory(BRIEFLY);
	await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "working" }, ctx));
	// Their first runs are over: each answer from now on is for the story.
	for (const loop of ["code", "review", "ship"])
		await world.run(
			factory,
			loop,
			`the first run of ${loop}`,
			({ lastRunAt, running }) => (lastRunAt ?? 0) > 0 && !running,
		);
	const at = (state: Item["state"]) => issue({ state });
	const steps: readonly (readonly [Task, Item["state"]])[] = [
		["code", "building"],
		["review", "reviewing"],
		["ship", "fixing"],
		["review", "reviewing"],
		["ship", "fixing"],
		["review", "reviewing"],
	];
	// Each answer but the first is what the end of the session before brings.
	world.says(
		...steps.map(([task, state], step) => ({
			waitFor: `${step}`,
			answer: { ...nothing, items: [at(state)], actions: [start(at(state), { task, folder: world.clones })] },
		})),
		{ waitFor: `${steps.length}`, answer: { ...nothing, items: [at("merged")] } },
	);
	world.engine.allow("0");
	await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
	const seen: SessionId[] = [];
	for (const [step, [task]] of steps.entries()) {
		world.engine.allow(`${step}`);
		const itsSession = (row: { building: SessionId | null; review: SessionId | null }) =>
			task === "review" ? row.review : row.building;
		const [line] = await world.board(factory, `step ${step}`, ([row]) => {
			const session = row === undefined ? null : itsSession(row);
			return session !== null && !seen.includes(session);
		});
		const session = itsSession(line!)!;
		seen.push(session);
		assert.equal(await world.stateOf(session), "live", `${task} at work`);
		assert.equal(await world.sessions(), 1, `only ${task} is in the list`);
		// The engine hasn't answered its end yet: it goes all the same.
		await world.becomes(session, "archived");
		assert.equal(await world.sessions(), 0, `${task} is done`);
	}
	world.engine.allow(`${steps.length}`);
	await world.board(factory, "the merge", ([row]) => row?.state === "merged");
	assert.equal(await world.sessions(), 0);
	for (const session of seen) assert.equal(await world.stateOf(session), "archived", "kept for its days");
});

it("stays while it asks in the Inbox, and goes once the answer came an hour later and the work went on", async () => {
	const code = 'return await tools.souliane__inbox__questions__ask({ question: "Net or gross?" });';
	// There a person is asked at once.
	world.engine.isPublic = true;
	const { factory, session } = await building([{ tool: "codemode", input: { code } }, "I asked.", "Net it is."]);
	await world.board(factory, "its question", ([row]) => row?.waits === "answer");
	const [card] = await world.cards(1);
	stopTheClock();
	mock.timers.tick(3_600_000);
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live");
	mock.timers.reset();

	await world.as(async (ctx) =>
		(await ctx.get(Request, { request: card!.request })).answer!({ answer: { text: "Net" } }, ctx),
	);
	assert.equal((await world.told(1)).length, 1);
	await world.becomes(session, "archived");
	await world.transcript(session, "what it did with it", (now) => JSON.stringify(now).includes("Net it is."));
});

it("stays while somebody has it open, also over a reload, and goes a little after they left", async () => {
	const { session } = await building(BRIEFLY);
	const before = await world.enter(session);
	await world.told(1);
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live");
	stopTheClock();
	await before();
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live", "their page is only away");

	const leave = await world.enter(session);
	mock.timers.tick(LEFT_MS);
	await pause(LOOKS_MS);
	await leave();
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live", "counted from when they were last in it");
	await goesInTime(session);
});

it("that a person brought back stays while they are in it, and goes a little after they left", async () => {
	const { session } = await building(BRIEFLY);
	await world.becomes(session, "archived");
	stopTheClock();
	await world.restore(session);
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live", "on their way into it");

	const leave = await world.enter(session);
	mock.timers.tick(LEFT_MS);
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live", "in it, however long");
	await leave();
	await pause(LOOKS_MS);
	mock.timers.tick(LEFT_MS - 60_000);
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live", "a call came in between");
	await goesInTime(session);
});

/** It waits for one look after another, so a busy machine needs longer than other tests get. */
const LONG = { timeout: 300_000 };

it("that a person archived themselves gets the same time when they bring it back", LONG, async () => {
	const { session } = await building([{ tool: "bash", input: { command: "sleep 4" } }, "Done."]);
	await world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => withTicks(pi, "move") !== undefined, within("Move", ctx));
		await withTicks(pi, "move")!.archiveWorkspace({ workspace: session, archived: true }, ctx);
	});
	await world.told(1);
	await pause(LOOKS_MS);
	stopTheClock();
	await world.restore(session);
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live");
	await goesInTime(session);
});

it("that was open when Pi started again isn't taken before its page is back", async () => {
	const { session } = await building(BRIEFLY);
	const first = await world.enter(session);
	await world.told(1);
	await world.restart();
	await first().catch(() => undefined);
	// Longer than any page should need: a busy machine lets it wait.
	await pause(LOOKS_MS + 6000);
	const leave = await world.enter(session);
	assert.equal(await world.stateOf(session), "live");
	stopTheClock();
	await leave();
	await pause(LOOKS_MS);
	await goesInTime(session);
});

it("that stood there finished before the update goes too", async () => {
	const { session } = await building(BRIEFLY);
	await world.becomes(session, "archived");
	// As the version before left it: its agent done, its work not over, and still in the list.
	await world.restore(session);
	const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
	await store.exec(`UPDATE "souliane.factory.store:souliane.factory.sessions" SET "archived" = 0`);
	await store.close();
	await world.restart();
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(session), "live", "somebody may have had it open");
	stopTheClock();
	await goesInTime(session);
});

it("is between two tries and after a restart, not done: it stays", async () => {
	// A request the model can't answer: the factory tells it to go on later.
	const factory = await world.factory(["\u0001call nothing {"]);
	const item = issue({ key: `${SHOP}#7` });
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
		{ answer: { ...nothing, items: [item] } },
	);
	await world.only(factory, "code");
	const [line] = await world.board(factory, "the session", ([row]) => row !== undefined && row.building !== null);
	await world.with(factory, (held, ctx) => until(held.pause!, (now) => now !== null, within("the pause", ctx)));
	await pause(LOOKS_MS);
	assert.equal(await world.stateOf(line!.building!), "live");
	await world.restart();
	await pause(LOOKS_MS + 6000);
	assert.equal(await world.stateOf(line!.building!), "live");
});
