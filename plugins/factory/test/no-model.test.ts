// A Pi that has models and no default for new sessions, as a new one is: nothing starts in vain, everything says what is
// missing, and it goes on by itself once a person chose a model.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	sessionOf,
	ThingsList,
	type TypedPath,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { AgentKind, SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { followed, type WatchDesk } from "../../shared/session-watch.ts";
import { comes } from "../../shared/test/comes.ts";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { factoryPlugin } from "../plugin.ts";
import { issue, nothing, SHOP, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

/** A script entry pi-ai can't read: the model's request fails. */
const NO_ANSWER = "\u0001call nothing {";
const NONE = "No model is chosen for the agents. Choose one in the factory's settings.";
const FIRST = /Choose a model first, in the settings/;

const input = () => ({
	location: { machine: world.machine, folder: world.clones as TypedPath },
	repositories: [SHOP],
	preset: "working",
});

function make(given: object): Promise<FactoryId> {
	return world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeThing !== undefined, within("Make in Pi", ctx));
		return (await pi.makeThing!({ kind: FactoryKind.name, name: "Factory", input: given }, ctx)).thing as FactoryId;
	});
}

/** Chooses Pi's default for new sessions, as a person does in Pi's settings. */
function choosePisDefault(model: ModelChoice): Promise<unknown> {
	return world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: world.pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the defaults", ctx));
		const held = await ctx.get(SessionDefaultsKind.contract, { workspace: world.pi, thing: rows[0]!.thing as never });
		await until(held.state, () => held.setFields !== undefined, within("their change", ctx));
		return held.setFields!({ model }, ctx);
	});
}

/** The engine wants an issue built. It is at work until its session has ended, however often a loop looks meanwhile. */
function wantsWork() {
	const item = issue();
	return [
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
		{ answer: { ...nothing, items: [item] } },
	];
}

/** How the first session ended, once the engine is told. */
async function firstEnd(): Promise<readonly string[]> {
	const ended = () =>
		world
			.asked()
			.filter(({ at }) => at === "start")
			.flatMap(({ input: { runs } }) => runs.map((run) => run.ended));
	await comes("its first end", () => ended().length > 0);
	return ended();
}

/** Until the factory no longer says that something holds it up. */
function goesOn(factory: FactoryId): Promise<unknown> {
	return world.with(factory, (held, ctx) =>
		until(held.pause!, (now) => now === null, within("the end of the pause", ctx)),
	);
}

describe("a Pi without a default model", () => {
	it("gets a factory that works from its making, with the model chosen there", async () => {
		const model = await world.model(["Done."]);
		await assert.rejects(make(input()), FIRST);
		world.says(...wantsWork());
		const factory = await make({ ...input(), model });
		await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
		assert.deepEqual(await firstEnd(), ["finished"]);
	});

	it("lets no loop be switched on, and warns", async () => {
		const factory = await make({ ...input(), preset: "off" });
		await world.with(factory, async (held, ctx) => {
			for (const preset of ["working", "reviews"]) await assert.rejects(held.choosePreset!({ preset }, ctx), FIRST);
			await assert.rejects(held.switchLoop!({ loop: "code", on: true }, ctx), FIRST);
			await held.choosePreset!({ preset: "off" }, ctx);
			const warned = ([row]: readonly { readonly warnings: readonly { readonly text: string }[] }[]) =>
				row?.warnings.some(({ text }) => text === NONE) === true;
			await until(held.repositories!, warned, within("the warning", ctx));
		});
	});

	it("has work wait without a session and without a try, until Pi has a default", async () => {
		const factory = await world.factory(["Done."]);
		const good = await world.with(factory, async (held, ctx) => (await until(held.settings!, () => true, ctx)).model);
		world.says({ answer: nothing });
		await world.only(factory, "code");
		await world.ran(factory, "code");
		await world.with(factory, (held, ctx) => held.changeSettings!({ model: null }, ctx));
		world.says(...wantsWork());
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
		const why = await world.with(factory, (held, ctx) =>
			until(held.pause!, (now) => now !== null, within("the pause", ctx)),
		);
		assert.deepEqual(why, { text: NONE, until: null });
		const [waiting] = await world.board(factory, "its line", (rows) => rows.length > 0);
		assert.equal(waiting!.building, null);
		assert.deepEqual(
			world.asked().flatMap(({ input: { runs } }) => runs),
			[],
			"no try is told",
		);

		// One look more changes nothing: it still waits.
		await world.ran(factory, "code");
		assert.equal(await world.made(), 0);

		await choosePisDefault(good!);
		assert.deepEqual(await firstEnd(), ["finished"]);
		await goesOn(factory);
	});

	it("says no longer that it has none, once there is one, also where the work that waited was taken back", async () => {
		const factory = await world.factory(["Done."]);
		const good = await world.with(factory, async (held, ctx) => (await until(held.settings!, () => true, ctx)).model);
		world.says({ answer: nothing });
		await world.only(factory, "code");
		await world.ran(factory, "code");
		await world.with(factory, (held, ctx) => held.changeSettings!({ model: null }, ctx));
		world.says(...wantsWork());
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
		await world.with(factory, (held, ctx) => until(held.pause!, (now) => now !== null, within("the pause", ctx)));
		const item = issue({ state: "closed" });
		world.says({ answer: { ...nothing, items: [item], actions: [{ type: "stop", key: item.key }] } });
		await world.ran(factory, "code");
		await choosePisDefault(good!);
		world.pass(2 * 60_000);
		await goesOn(factory);
		assert.equal(await world.made(), 0);
	});
});

it("a session whose model gives no answer goes on with another one as soon as a person chose it", async () => {
	const factory = await world.factory([NO_ANSWER]);
	world.says(...wantsWork());
	await world.only(factory, "code");
	await world.with(factory, (held, ctx) => until(held.pause!, (now) => now !== null, within("the pause", ctx)));
	const model = await world.model(["Done."]);
	await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
	assert.deepEqual(await firstEnd(), ["finished"]);
	assert.equal(await world.with(factory, (held, ctx) => until(held.pause!, () => true, ctx)), null);
});

// Two outages, one after the other: twice the time the others have.
it("a session is told of each new model, also of one after a second outage", { timeout: 240_000 }, async () => {
	const factory = await world.factory([NO_ANSWER]);
	world.says(...wantsWork());
	await world.only(factory, "code");
	const pauses = (isPaused: boolean) =>
		world.with(factory, (held, ctx) =>
			until(held.pause!, (now) => isPaused !== (now === null), within("the pause or its end", ctx)),
		);
	const choose = async (script: string) => {
		await pauses(true);
		const model = await world.model([script]);
		await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
		await pauses(false);
	};
	await choose(NO_ANSWER);
	await choose("Done.");
	assert.deepEqual(await firstEnd(), ["finished"]);
	const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
	const said = JSON.stringify(await world.transcript(line!.building!, "its words", () => true));
	assert.equal(said.split("You have another model now").length - 1, 2);
});

it("a session that somebody gave another model by hand is taken up at once, and keeps it", async () => {
	const model = await world.model(["Done."]);
	const factory = await world.factory([NO_ANSWER]);
	world.says(...wantsWork());
	await world.only(factory, "code");
	await world.with(factory, (held, ctx) => until(held.pause!, (now) => now !== null, within("the pause", ctx)));
	const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
	const session = line!.building!;
	await world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the agent", ctx));
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
		const conversation = await until(agent.main, (main) => main !== null, within("its conversation", ctx));
		await agent.setModel!({ conversation: conversation!, model }, ctx);
	});
	// Longer than the factory takes between two looks in a pause.
	await pause(12_000);
	await world.say(session, "Go on.");
	assert.deepEqual(await firstEnd(), ["finished"]);
	assert.equal(await world.with(factory, (held, ctx) => until(held.pause!, () => true, ctx)), null);
});

it("a session that lost its model gets the one there is now, and goes on", async () => {
	const model = await world.model(["Done."]);
	const session = await world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
		const { location } = input();
		const given = { model: null, location: { kind: "folder", location } };
		const made = await pi.makeWorkspace!({ kind: SessionWorkspace.name, name: "Lost", input: given }, ctx);
		return sessionOf(made.workspace);
	});
	await world.say(session, "Go.");
	let asked = 0;
	const desk: WatchDesk = {
		halted: async () => false,
		asks: async () => null,
		reached: async () => null,
		unreachable: () => assert.fail("it isn't said to be out of reach"),
		model: async () => {
			asked += 1;
			return model;
		},
	};
	const { host } = world.server;
	const ended = await host.root(
		(ctx) =>
			followed(
				host,
				desk,
				{ session, run: "r1", minutes: 5, from: { plugin: factoryPlugin.name, name: "Factory" } },
				ctx,
			),
		context,
	);
	assert.deepEqual([ended, asked], ["finished", 1]);
});
