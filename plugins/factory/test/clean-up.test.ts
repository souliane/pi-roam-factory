// What finished work leaves behind, on a real server: its sessions leave the lists at once and are deleted after the days
// people chose, never while anything they worked on is open; and what waits says why.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { ids, within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import { FactoryStore } from "../own.server.ts";
import { issue, nothing, SHOP, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

async function machineOf({ server, pi, machine }: World) {
	const keep = (await server.host.registry(MachineConnections, context)).value;
	const reached = await server.host.root(
		async (ctx) => reachMachine(await ctx.get(Things, {}), keep, pi, machine, ctx),
		context,
	);
	assert.ok(reached !== undefined);
	return reached;
}

/** The step of a session that built #7. */
const BUILT = {
	key: issue().key,
	from: "building",
	to: "proposed",
	when: "The session ended",
	only: "",
	by: "agent",
	note: "Pushed.",
} as const;

/** Whose sessions the history of #7 names. */
async function sessionsIn(factory: FactoryId): Promise<(SessionId | null)[]> {
	return world.server.host.root(async (ctx) => {
		const { history } = await ctx.get(FactoryStore, {});
		const { items } = await history.of.page({ factory, name: SHOP, key: BUILT.key }, 10, ctx);
		return items.map(({ session }) => session);
	}, context);
}

/** A piece of work built in a session, which ended; then its items become `later`. */
async function built(keepDays: number, later: readonly Item[]) {
	const factory = await world.factory(["Done."]);
	await world.with(factory, (held, ctx) => held.changeSettings!({ keepDays }, ctx));
	const item = issue();
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
		{ answer: { ...nothing, items: [{ ...item, state: "proposed" }], steps: [BUILT] } },
		{ answer: { ...nothing, items: later } },
	);
	await world.only(factory, "code");
	const [line] = await world.board(factory, "the proposal", ([row]) => row?.state === "proposed");
	return { factory, session: line!.building! };
}

describe("the session of finished work", () => {
	it("leaves the lists once its agent is done, and is kept for the days people chose", async () => {
		const { factory, session } = await built(3, [issue({ state: "closed" })]);
		await world.becomes(session, "archived");
		await world.ran(factory, "code");
		assert.deepEqual(await sessionsIn(factory), [session]);
		await world.with(factory, (held, ctx) => held.changeSettings!({ keepDays: 0 }, ctx));
		await world.becomes(session, "gone");
		const [line] = await world.board(factory, "no link to it", ([row]) => row?.building === null);
		assert.equal(line!.state, "closed", "the line stays");
		assert.deepEqual(await sessionsIn(factory), [null], "its history too, without a link that leads nowhere");
	});

	it("isn't deleted while the pull request on its branch is open", async () => {
		const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "stuck" });
		const { factory, session } = await built(0, [issue({ state: "closed" }), pull]);
		await world.becomes(session, "archived");
		await world.ran(factory, "code");
		// Longer than the store takes until it looks at what to delete.
		await pause(35_000);
		assert.equal(await world.stateOf(session), "archived");
	});

	it("is said on its repository while it can't be deleted, and goes once that works", async () => {
		const { factory, session } = await built(0, [issue({ state: "closed" })]);
		const { uploads } = await machineOf(world);
		const its = join(uploads, session);
		mkdirSync(its, { recursive: true });
		writeFileSync(join(its, "basket.png"), "x");
		chmodSync(its, 0o500);
		const said = (what: string, done: (texts: readonly string[]) => boolean) =>
			world.with(factory, (held, ctx) =>
				until(held.repositories!, ([row]) => done(row!.warnings.map(({ text }) => text)), within(what, ctx)),
			);
		try {
			await world.ran(factory, "code");
			const [row] = await said("why it is still there", ([text]) => text !== undefined);
			assert.match(row!.warnings[0]!.text, /^A finished session could not be deleted: .+ It is tried again\.$/);
		} finally {
			chmodSync(its, 0o700);
		}
		// The next try would come after a minute; a server that starts tries at once.
		await world.restart();
		await world.becomes(session, "gone");
		await comes("its folder gone", () => !existsSync(its));
		await said("nothing left to say", (texts) => texts.length === 0);
	});

	it("goes with its repository, and with its factory", async () => {
		const { factory, session } = await built(3, [issue({ state: "proposed" })]);
		await world.with(factory, (held, ctx) => held.removeRepository!({ repository: SHOP }, ctx));
		await world.becomes(session, "archived");
		await world.server.host.root(async (ctx) => (await ctx.get(Things, {})).remove({ thing: factory }, ctx), context);
		await world.becomes(session, "gone");
	});
});

describe("a session that can't be made", () => {
	it("uses up no try: everything waits and says why, and goes on once a person chose another model", async () => {
		const factory = await world.factory(["Done."]);
		const good = await world.with(factory, async (held, ctx) => (await until(held.settings!, () => true, ctx)).model);
		await world.with(factory, (held, ctx) =>
			held.changeSettings!({ model: { ...good!, model: ids.model("gone-1") } }, ctx),
		);
		const warned = await world.with(factory, (held, ctx) =>
			until(held.repositories!, ([row]) => (row?.warnings.length ?? 0) > 0, within("the warning", ctx)),
		);
		assert.match(warned[0]!.warnings[0]!.text, /^The model chosen for the agents can't be used/);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
			{ answer: { ...nothing, items: [{ ...item, state: "proposed" }] } },
		);
		await world.only(factory, "code");
		const pause = await world.with(factory, (held, ctx) =>
			until(held.pause!, (now) => now !== null, within("the pause", ctx)),
		);
		assert.match(pause!.text, /^The model chosen for the agents can't be used.*settings\.$/);
		assert.deepEqual(
			world.asked().flatMap(({ input }) => input.runs),
			[],
			"no try is told",
		);
		await world.with(factory, (held, ctx) => held.changeSettings!({ model: good }, ctx));
		await world.board(factory, "the proposal", ([row]) => row?.state === "proposed");
		assert.equal(await world.with(factory, (held, ctx) => until(held.pause!, () => true, ctx)), null);
	});
});

describe("a session that waits", () => {
	it("says that the machine is full, and starts when it no longer is", async () => {
		const factory = await world.factory(["Done."]);
		world.engine.machineRoom = { kind: "full", of: "disk", text: "1.2 GB of disk free" };
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "the reason", ([row]) => row?.waits === "busy");
		assert.equal(line!.busy, "1.2 GB of disk free");
		world.engine.machineRoom = { kind: "free" };
		await world.board(factory, "its start", ([row]) => row?.waits === null && row.building !== null);
	});
});
